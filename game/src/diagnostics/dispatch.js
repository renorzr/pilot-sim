// Keep a small per-tab history across renderer restarts. Never persist URLs,
// exception text or arbitrary application state in the diagnostic timeline.
const traceKey='dispatch-trace';
const phases=new Set(['boot','navigate','reload','back_forward','discarded','visible','hidden','pagehide','pageshow',
 'menu','edit','cancel','resume','request','briefing','retry','interrupted','start','create','prefetch','dispose',
 'assets','aircraft','imagery','download','decompress','decode','models','roads','cache','save','ready',
 'upload','rendered','warming','warmed','lost','restored','failure','resource','exception','rejection']);
const metrics=['request','percent','loadedBytes','totalBytes','completed','total','worlds','textures','geometries','code','heapMiB'];
function clean({phase,time,airport,...data}){
 if(!phases.has(phase)||!Number.isFinite(time))return null;
 const row={phase,time};
 if(typeof airport==='string'&&/^[a-z0-9-]{1,36}(@[0-9]{2}[LRC]?)?$/.test(airport))row.airport=airport;
 for(const key of metrics)if(Number.isFinite(data[key]))row[key]=data[key];
 return row;
}
export function createDispatchTrace(){
 let storage,rows=[];
 try{
  storage=globalThis.sessionStorage;
  const previous=JSON.parse(storage.getItem(traceKey));
  if(Array.isArray(previous))rows=previous.slice(-40).map(clean).filter(Boolean);
 }catch{/* Restricted or invalid storage must not block launch. */}
 function mark(phase,airport,data={}){
  const row=clean({...data,phase,airport,time:Date.now(),heapMiB:Math.round(globalThis.performance?.memory?.usedJSHeapSize/1048576)});
  if(!row)return;
  rows.push(row);
  if(rows.length>40)rows.shift();
  try{storage?.setItem(traceKey,JSON.stringify(rows));}catch{storage=null;}
 }
 return {mark,snapshot:()=>rows.map(row=>({...row}))};
}
