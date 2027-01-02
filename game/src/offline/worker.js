// Classic worker. The build prepends the immutable {id, index, hash} release.
const scope=self.registration.scope,prefix='yunji:'+scope+':';
const absolute=path=>new URL(path,scope).href;
const entry=absolute('index.html'),control=absolute('.offline/state'),ownership=absolute('.offline/routes');
const storage=id=>caches.open(prefix+id);
const read=async(cache,key,fallback)=>(await (await cache.match(key))?.json())??fallback;
const write=(cache,key,value)=>cache.put(key,Response.json(value));
const state=async()=>read(await storage('control'),control,{current:release,pins:{}});
const localWindows=async()=>(await clients.matchAll({type:'window',includeUncontrolled:true}))
 .filter(c=>[scope,entry].includes(c.url.split(/[?#]/)[0]));
const canonical=url=>new URL(url,scope).href.split(/[?#]/)[0];
const manifests=new Map();

async function verified(url,sha,bytes){
 const response=await fetch(url,{mode:'cors',credentials:'same-origin',cache:'no-store',redirect:'error'});
 if(response.status!==200||response.type==='opaque')throw Error('HTTP '+response.status);
 const body=await response.arrayBuffer();
 if(bytes!==undefined&&body.byteLength!==bytes)throw Error('size');
 const hash=await crypto.subtle.digest('SHA-256',body);
 if(Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')!==sha)throw Error('version');
 return new Response(body,{headers:{'Content-Type':response.headers.get('Content-Type')||'application/octet-stream',
  'Content-Length':String(body.byteLength),'X-Yunji-Hash':sha}});
}

function inventory(version){
 if(!manifests.has(version.id))manifests.set(version.id,(async()=>{
  const cache=await storage(version.id),index=absolute(version.index);
  let response=await cache.match(index);
  if(!response){
   response=await verified(index,version.hash);
   await cache.put(index,response.clone());
  }
  const {files,packs,origin,shell,media={}}=await response.json(),byUrl=new Map(),byPath=new Map();
  for(const [path,[bytes,sha]] of Object.entries(files)){
   const pack=origin&&packs.find(p=>path.startsWith(p.prefix));
   const key=media[path]??(pack?pack.path+path.slice(pack.prefix.length):null);
   const url=absolute(key?origin.replace(/\/+$/,'')+'/'+key:path);
   byUrl.set(url,{url,path,bytes,sha});byPath.set(path,byUrl.get(url));
  }
  return {cache,byUrl,shell:shell.map(path=>byPath.get(path)),index};
 })().catch(error=>{manifests.delete(version.id);throw error;}));
 return manifests.get(version.id);
}
async function cached(cache,file){
 const response=await cache.match(file.url);
 if(response?.status===200&&response.headers.get('X-Yunji-Hash')===file.sha&&
    Number(response.headers.get('Content-Length'))===file.bytes)return response;
}
async function ensure(cache,file){
 if(await cached(cache,file))return;
 await cache.put(file.url,await verified(file.url,file.sha,file.bytes));
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
 try{
  const {cache,shell}=await inventory(release);
  for(const file of shell)await ensure(cache,file);
 }catch(error){
  for(const client of await localWindows())client.postMessage({type:'cache-error',quota:error.name==='QuotaExceededError'});
  const saved=await read(await storage('control'),control,null);
  if(saved?.current.id!==release.id)await caches.delete(prefix+release.id);
  throw error;
 }
})()));

// Browsers activate a waiting worker on last-tab close. Keep the selected
// content release independent of this lifecycle, even on the next cold start.
async function collect(saved){
 const live=new Set((await localWindows()).map(c=>c.id));
 for(const id of Object.keys(saved.pins))if(!live.has(id))delete saved.pins[id];
 await write(await storage('control'),control,saved);
 const keep=new Set([release,saved.current,...Object.values(saved.pins)].map(v=>prefix+v.id));
 if(self.registration.waiting||self.registration.installing)return;
 for(const name of await caches.keys())if(name.startsWith(prefix)&&name!==prefix+'control'&&!keep.has(name)){
  await caches.delete(name);
  manifests.delete(name.slice(prefix.length));
 }
}
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 await collect(await state());
 await clients.claim();
})()));

async function ranged(response,header){
 if(!header)return response;
 const match=/^bytes=(\d*)-(\d*)$/.exec(header);
 if(!match||!match[1]&&!match[2])return response;
 const body=await response.blob(),size=body.size;
 const start=match[1]?Number(match[1]):Math.max(0,size-Number(match[2]));
 const end=match[1]&&match[2]?Math.min(size-1,Number(match[2])):size-1;
 if(start>end||start>=size)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}});
 return new Response(body.slice(start,end+1),{status:206,headers:{
  'Content-Type':body.type,'Accept-Ranges':'bytes','Content-Length':String(end-start+1),
  'Content-Range':'bytes '+start+'-'+end+'/'+size}});
}
const pending=new Map();
async function serve(event){
 const request=event.request,url=canonical(request.url);
 const navigation=request.mode==='navigate'&&(url===scope||url===entry);
 const saved=await state(),version=navigation?saved.current:saved.pins[event.clientId]??saved.current;
 const {cache,byUrl,index}=await inventory(version);
 if(url===index)return await cache.match(index)||fetch(request);
 const file=byUrl.get(navigation?entry:url);
 if(!file)return fetch(request);
 let response=await cached(cache,file);
 if(!response){
  const key=version.id+file.url;
  if(!pending.has(key))pending.set(key,(async()=>{
   const result=await verified(file.url,file.sha,file.bytes);
   try{await cache.put(file.url,result.clone());}
   catch(error){
    for(const client of await localWindows())client.postMessage({type:'cache-error',quota:error.name==='QuotaExceededError'});
   }
   return result;
  })().finally(()=>pending.delete(key)));
  response=(await pending.get(key)).clone();
 }
 return ranged(response,request.headers.get('range'));
}
self.addEventListener('fetch',event=>{
 if(event.request.method!=='GET')return;
 event.respondWith(serve(event));
});

function airportFiles(files,group){
 return files.filter(({path})=>group.folders.some(folder=>path.startsWith('assets/cities/'+folder+'/'))&&
  (!group.layout||path.startsWith(group.layout))||path==='assets/maps/'+(group.id==='lax'?'lax-city':group.id)+'-source.json');
}
function sharedFlightFile({path},groups){
 const match=path.match(/^assets\/([a-z-]+)-(?:city-world|city|signals)-[\w-]{8}\.js$/);
 if(match&&match[1]!=='mapped')return groups.some(g=>g.folders.includes(match[1])||g.region===match[1]);
 return /^assets\/(?:[^/]+\.(?:js|css)|brand\/cloudline_air_horizontal|terrain\/|gpws\/|boarding-announcements\/.*\.flac|(?:tree|sky|grass|asphalt)\.)/.test(path)
  &&!/^assets\/(?:aircraftReview|viewer|recorded-airports|departure|scene|nyc-city)-/.test(path);
}
async function inspect(data,version,port){
 const {cache,byUrl,shell,index}=await inventory(version);
 const files=[...byUrl.values()],groups=data.groups.map(g=>({...g,files:airportFiles(files,g)}));
 const routes=await read(cache,ownership,{});
 if(data.clear){
  const removed=groups.find(g=>g.id===data.clear);
  const drop=new Set(removed.files);
  for(const [url,ids] of Object.entries(routes))if(ids.includes(removed.id)){
   drop.add(byUrl.get(url));delete routes[url];
  }
  const kept=new Set(Object.values(routes).flat());
  const retain=groups.filter(g=>kept.has(g.id));
  for(const g of retain)for(const file of g.files)drop.delete(file);
  for(const file of drop)if(file)await cache.delete(file.url);
  await write(cache,ownership,routes);
  return {keepRegion:retain.some(g=>g.region===removed.region)};
 }
 const {airports,urls,boarding}=data.plan;
 const selected=groups.filter(g=>airports.includes(g.id));
 const needed=new Set([...shell,...files.filter(f=>sharedFlightFile(f,selected)),...selected.flatMap(g=>g.files)]);
 for(const url of urls){
  const file=byUrl.get(canonical(url));
  if(!file)return {missing:[canonical(url)],error:'version'};
  needed.add(file);
 }
 for(const group of selected)if(!group.files.some(f=>f.path.startsWith('assets/cities/')))
  return {missing:[group.id],error:'version'};
 const keys=new Set((await cache.keys()).map(r=>r.url));
 const list=[...needed],missing=[];
 let done=0,next=0,error,failed;
 async function run(){
  while(next<list.length){
   const file=list[next++];
   if(!keys.has(file.url)||!await cached(cache,file)){
    keys.delete(file.url);
    if(data.prepare&&!error){
     try{
      await ensure(cache,file);
      if(!await cached(cache,file))throw Error('evicted');
      keys.add(file.url);
     }catch(e){
      error=e.name==='QuotaExceededError'?'quota':'download';failed=file.path;
     }
    }
    if(!keys.has(file.url))missing.push(file.path);
   }
   if(data.prepare&&++done%10===0)port.postMessage({progress:done,total:list.length});
  }
 }
 await Promise.all([run(),run(),run()]);
 if(data.prepare&&!missing.length&&boarding){
  routes[canonical(boarding)]=airports;
  await write(cache,ownership,routes);
 }
 const bytes=[...keys].reduce((n,url)=>n+(byUrl.get(url)?.bytes||0),Number((await cache.match(index))?.headers.get('Content-Length')||0));
 return {bytes,missing,failed,error,total:list.length,airports:groups.map(g=>({
  id:g.id,total:g.files.length,count:g.files.filter(f=>keys.has(f.url)).length,
  bytes:g.files.reduce((n,f)=>n+(keys.has(f.url)?f.bytes:0),0)
 }))};
}

function atMenu(client,initiator){
 return new Promise(resolve=>{
  const {port1,port2}=new MessageChannel();
  const timer=setTimeout(()=>{port1.close();resolve(false);},3500);
  port1.onmessage=e=>{clearTimeout(timer);port1.close();resolve(e.data===true);};
  client.postMessage({type:'at-menu',initiator},[port2]);
 });
}
async function apply(source,saved){
 const windows=await localWindows();
 if(!windows.some(c=>c.id===source.id)||!(await Promise.all(windows.map(c=>atMenu(c,c.id===source.id)))).every(Boolean))
  return {blocked:true};
 const {cache,shell}=await inventory(release);
 for(const file of shell)await ensure(cache,file);
 // Pin already-open documents until they navigate. Other tabs do not reload.
 for(const c of await localWindows())saved.pins[c.id]??=saved.current;
 saved.current=release;
 await write(await storage('control'),control,saved);
 await self.skipWaiting();
 return {updated:true};
}
let queue=Promise.resolve();
self.addEventListener('message',event=>{
 const port=event.ports[0],data=event.data;
 if(!port||!event.source?.url.startsWith(scope))return;
 const task=queue.then(async()=>{
  const saved=await state(),version=saved.pins[event.source.id]??saved.current;
  if(data.type==='version'){
   if(Object.keys(saved.pins).length)await collect(saved);
   return {update:release.id!==version.id};
  }
  if(data.type==='apply')return apply(event.source,saved);
  if(data.type==='resources')return inspect(data,version,port);
 });
 queue=task.catch(()=>{});
 event.waitUntil(task.then(result=>port.postMessage(result),e=>port.postMessage({error:e.name==='QuotaExceededError'?'quota':'storage'})));
});
