import {useEffect,useLayoutEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {CloudArrowDown,ArrowsClockwise} from '@phosphor-icons/react';
import {AIRPORTS} from '../airports/registry.js';
import {clearCityResources} from '../airports/city-persistent-cache.js';
import {MenuButton,MenuDialog} from '../MenuComponents.jsx';
import {useLanguage} from '../i18n/hooks.js';
import {airportGroup,routeResources} from './route.js';
import {subscribe,snapshot,setMenu,resources,confirmUpdate} from './client.js';
import './offline.css';

const groups=AIRPORTS.map(airportGroup);
const size=n=>(n/1048576).toFixed(1)+' MiB';
const useStatus=()=>useSyncExternalStore(subscribe,snapshot);
const failure=(error,en)=>error==='quota'?
 (en?'Not enough space. Clear an airport or play online.':'空间不足，请清理机场或继续在线使用。'):
 (en?'Cache unavailable. You can still play online.':'暂时无法缓存，可继续在线使用。');

export function HomeOffline({active}){
 const {online,ready,update,error}=useStatus(),en=useLanguage()==='en';
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 useLayoutEffect(()=>{setMenu(active?'paused':'idle');return ()=>setMenu(false);},[active]);
 if(!import.meta.env.PROD)return null;
 async function apply(){
  setBusy(true);
  try{
   const result=await confirmUpdate();
   if(result.blocked)setMessage(en?'Return to the home menu in all other windows and end any paused flights.':'请先在其他窗口结束飞行（包括暂停的航班）并回到首页。');
   else if(result.error)setMessage(failure(result.error,en));
  }catch{setMessage(failure(null,en));}
  finally{setBusy(false);}
 }
 return <>
  <MenuButton className="offline-home" onClick={()=>{setOpen(true);setMessage('');}}>
   {update?<ArrowsClockwise/>:<CloudArrowDown/>}
   {update?(en?'Update available':'有新版本'):!online?(en?'Offline':'当前离线'):error?(en?'Cache warning':'缓存提示'):
    ready?(en?'Offline flights':'离线飞行'):(en?'Offline setup':'离线准备')}
  </MenuButton>
  {open&&<MenuDialog name="offline-home" title={en?'Offline flights':'离线飞行'} onClose={()=>setOpen(false)}>
   <p>{ready?(en?'Home is cached. Open Airline flights to prepare a route or clear airports.':'已缓存主菜单。在「航线执飞」中可下载航线或清理机场。'):
    error||!navigator.serviceWorker?failure(error,en):(en?'Preparing the home menu…':'正在缓存主菜单…')}</p>
   {ready&&error&&<p role="alert">{failure(error,en)}</p>}
   {update&&<>
    <p>{active?(en?'Updating ends this paused flight and reloads the app.':'更新将结束当前暂停的航班并重新载入。'):
     (en?'The new version is ready. Reload to use it.':'新版已准备好，确认后将重新载入。')}</p>
    {message&&<p role="alert">{message}</p>}
    <footer><MenuButton disabled={busy} onClick={()=>setOpen(false)}>{en?'Later':'暂不更新'}</MenuButton>
     <MenuButton disabled={busy} primary className="offline-update" onClick={apply}>{en?'Update now':'确认更新'}</MenuButton></footer>
   </>}
  </MenuDialog>}
 </>;
}

export function RouteOffline({route,runways,appearance,children}){
 const language=useLanguage(),en=language==='en';
 const {ready,online,error}=useStatus();
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[progress,setProgress]=useState(null);
 const [report,setReport]=useState(null),[estimate,setEstimate]=useState(null);
 const sequence=useRef(0),working=useRef(false);
 const plan=useMemo(()=>routeResources(route,runways,appearance,language),[route,runways,appearance,language]);
 const complete=report?.plan===plan&&!report.error&&report.missing?.length===0;
 async function inspect({prepare=false,clear,launch}={}){
  const ticket=++sequence.current;
  working.current=true;setBusy(true);setProgress(null);
  try{
   if(!ready)throw Error('Unavailable');
   if(clear){
    const result=await resources({groups,plan,clear});
    if(result.error)throw Error(result.error);
    await clearCityResources(groups.find(g=>g.id===clear),result.keepRegion);
   }
   const result=await resources({groups,plan,prepare},setProgress);
   if(sequence.current!==ticket)return;
   setReport({...result,plan});
   if(launch){
    if(!result.error&&!result.missing?.length)launch();
    else setOpen(true);
   }
   setEstimate(await navigator.storage?.estimate?.().catch(()=>null));
  }catch{
   if(sequence.current===ticket){setReport({error:error||'storage',plan});if(launch)setOpen(true);}
  }finally{if(sequence.current===ticket){working.current=false;setBusy(false);setProgress(null);}}
 }
 useEffect(()=>{
  if(ready)inspect();
  const refresh=()=>{if(ready&&!working.current)inspect();};
  window.addEventListener('focus',refresh);
  return ()=>{sequence.current++;window.removeEventListener('focus',refresh);};
 },[plan,ready,online]);
 const label=complete?(en?'Ready offline':'离线可飞'):busy?(en?'Checking…':'正在核对…'):(en?'Prepare offline':'准备离线航线');
 const offline=<MenuButton className="route-offline" data-ready={complete} onClick={()=>{setOpen(true);if(!busy)inspect();}}>
   <CloudArrowDown/>{label}
  </MenuButton>;
 return <>
  {children(launch=>{if(online)launch();else if(!busy)inspect({launch});},offline)}
  {open&&<MenuDialog name="offline" title={en?'Offline storage':'离线资源'} onClose={()=>setOpen(false)}>
   <div className="offline-route"><strong>{route.flight.number} · {route.id.toUpperCase()}</strong>
    <span>{appearance.model.toUpperCase()} · {language.toUpperCase()}</span></div>
   <p role="status">{progress?progress.progress+' / '+progress.total:label}</p>
   {(report?.error||error&&!complete)&&<p role="alert">{failure(report?.error||error,en)}</p>}
   {!!report?.missing?.length&&<details open={!online||!!report.error}>
    <summary>{en?'Missing files':'缺失资源'} · {report.missing.length}</summary>
    <small>{(report.failed?[report.failed]:report.missing.slice(0,4)).join(' · ')}</small>
   </details>}
   <MenuButton primary className="offline-download" disabled={!online||busy||!ready} onClick={()=>inspect({prepare:true})}>
    {online?(en?'Download / repair':'下载或修复航线'):(en?'Reconnect to download':'联网后可重新下载')}
   </MenuButton>
   {report?.bytes!=null&&<p>{en?'App cache':'应用缓存'} · {size(report.bytes)}</p>}
   {estimate&&<small>{en?'Site storage estimate':'浏览器估算本站占用 / 配额'} · {size(estimate.usage)} / {size(estimate.quota)}</small>}
   <p>{en?'Airport scenery · Shared routes and saves are kept.':'机场场景 · 保留其他航线引用的资源和存档。'}</p>
   {report?.airports?.map(({id,count,total,bytes})=><div className="offline-row" key={id}>
    <strong>{AIRPORTS.find(a=>a.id===id).iata}</strong>
    <span>{count===total&&total?(en?'Cached':'已缓存'):count?(en?'Partial':'部分缓存'):(en?'Not cached':'未缓存')} · {size(bytes)}</span>
    <MenuButton disabled={busy} data-clear={id} onClick={()=>inspect({clear:id})}>{en?'Clear':'清理'}</MenuButton>
   </div>)}
  </MenuDialog>}
 </>;
}
