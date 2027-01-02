import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {runInNewContext} from 'node:vm';

const worker=await readFile(new URL('../src/offline/worker.js',import.meta.url),'utf8');
const hash=body=>createHash('sha256').update(body).digest('hex');
const groups=[{id:'one',region:'shared',folders:['town']},{id:'two',region:'shared',folders:['town']},
 {id:'three',region:'three',folders:['three']}];

function fixture(base,origin){
 const scope='https://flight.test'+base,stores=new Map(),network=new Map(),requests=[];
 const source={id:'page',url:scope,postMessage(data,ports){ports?.[0].postMessage(true);}};
 const clients={windows:[source],matchAll(){return this.windows;},claim(){}};
 let quota=false;
 const caches={
  async open(name){
   if(!stores.has(name)){
    const entries=new Map();
    stores.set(name,{
     entries,async keys(){return [...entries.keys()].map(url=>({url}));},
     async match(key){return entries.get(key)?.clone();},
     async delete(key){return entries.delete(key);},
     async put(key,value){
      if(quota&&key.includes('town'))throw new DOMException('full','QuotaExceededError');
      entries.set(key,value);
     },
    });
   }
   return stores.get(name);
  },
  async delete(key){return stores.delete(key);},
  async keys(){return [...stores.keys()];},
 };
 const town=(origin?new URL(origin,'https://flight.test').href.replace(/\/$/,'')+'/packs/cities/town/v1/':scope+'assets/cities/town/')+'terrain.gz';
 function build(id){
  const files={},listeners={},shell=['index.html','assets/main-'+id+'.js'];
  function add(path,body,url=scope+path){
   network.set(url,body);
   files[path]=[Buffer.byteLength(body),hash(body)];
  }
  for(const path of shell)add(path,id);
  add('assets/cities/town/terrain.gz','scenery',town);
  add('assets/cities/three/terrain.gz','other');
  add('assets/one.mp3','123456789');
  add('assets/two.mp3','second');
  const index='assets/offline-'+id+'.json';
  const manifest=JSON.stringify({files,shell,origin,packs:[{prefix:'assets/cities/town/',path:'packs/cities/town/v1/'}]});
  network.set(scope+index,manifest);
  const self={registration:{scope},addEventListener:(type,fn)=>{listeners[type]=fn;},skipWaiting(){}};
  const fetch=async url=>{
   requests.push(url);
   return network.has(url)?new Response(network.get(url)):new Response(null,{status:404});
  };
  runInNewContext(worker,{release:{id,index,hash:hash(manifest)},self,clients,caches,crypto,MessageChannel,URL,Response,fetch,setTimeout,clearTimeout});
  function event(type,fields={}){
   let done;
   listeners[type]({...fields,respondWith:p=>{done=p;},waitUntil:p=>{done=p;}});
   return done;
  }
  async function message(data){
   let result;
   await event('message',{data,source,ports:[{postMessage:value=>{result=value;}}]});
   return result;
  }
  const resources=(id,params={})=>message({type:'resources',groups,plan:{airports:[id,'three'],boarding:scope+'assets/'+id+'.mp3',urls:[scope+'assets/'+id+'.mp3']},...params});
  function get(url,range,mode='cors'){
   return event('fetch',{request:{url,mode,method:'GET',headers:new Headers(range?{Range:range}:{})},clientId:source.id});
  }
  return {event,message,resources,get,store:()=>stores.get('yunji:'+scope+':'+id)};
 }
 return {build,requests,scope,network,clients,town,setQuota:value=>quota=value};
}

for(const [base,origin] of [['/',''],['/game/','/_flight-assets'],['/game/','https://media.test']]){
 test('install, partial downloads, eviction and shared airport cleanup at '+base+' '+origin,async()=>{
  const f=fixture(base,origin),a=f.build('a');
  await a.event('install');await a.event('activate');
  assert.equal(f.requests.length,3);
  assert(!f.requests.includes(f.town));
  f.setQuota(true);
  const partial=await a.resources('one',{prepare:true});
  assert.equal(partial.error,'quota');assert(partial.missing.length);
  assert.equal(await (await a.get(f.town)).text(),'scenery');
  f.setQuota(false);
  for(const id of ['one','two'])assert.equal((await a.resources(id,{prepare:true})).missing.length,0);
  f.network.clear();
  const sound=f.scope+'assets/one.mp3?v=1';
  const response=await a.get(sound,'bytes=1-3');
  assert.equal(response.status,206);assert.equal(await response.text(),'234');
  assert.equal(await (await a.get(sound,'bytes=-2')).text(),'89');
  assert.equal((await a.get(sound,'bytes=9-')).status,416);
  assert.equal((await a.resources('one',{clear:'one'})).keepRegion,true);
  assert.equal((await a.resources('two')).missing.length,0);
  assert.equal((await a.resources('one')).missing[0],'assets/one.mp3');
  await a.store().delete(f.town);
  assert((await a.resources('two')).missing.includes('assets/cities/town/terrain.gz'));
  f.network.set(f.town,'damaged');
  assert.equal((await a.resources('two',{prepare:true})).error,'download');
  assert(!await a.store().match(f.town));
  f.network.set(f.town,'scenery');
  assert.equal((await a.resources('two',{prepare:true})).missing.length,0);
 });
}

test('failed or naturally activated updates cannot replace the selected release without consent',async()=>{
 const f=fixture('/sub/',''),a=f.build('a');
 await a.event('install');await a.event('activate');
 const bad=f.build('bad');
 f.network.set(f.scope+'index.html','wrong');
 await assert.rejects(bad.event('install'));
 assert(!bad.store());
 const b=f.build('b');
 await b.event('install');await b.event('activate');
 const navigate=async()=>await (await b.get(f.scope,null,'navigate')).text();
 assert.equal(await navigate(),'a');
 assert((await b.message({type:'version'})).update);
 f.clients.windows.push({id:'flight',url:f.scope,postMessage:(_,ports)=>ports[0].postMessage(false)});
 assert((await b.message({type:'apply'})).blocked);
 assert.equal(await navigate(),'a');
 f.clients.windows.pop();
 assert((await b.message({type:'apply'})).updated);
 assert.equal(await navigate(),'b');
 assert.equal(await (await b.get(f.scope+'assets/main-a.js')).text(),'a');
 f.clients.windows.length=0;
 await b.message({type:'version'});
 assert(!a.store());
});

test('diagnostic build ID follows content and offline checksums cover the stamped entry',async t=>{
 const {offlineBuild}=await import('../scripts/offline-build.mjs');
 const {mkdtemp,mkdir,writeFile,rm}=await import('node:fs/promises');
 const {tmpdir}=await import('node:os');
 const {join}=await import('node:path');
 const {fileURLToPath}=await import('node:url');
 const dir=await mkdtemp(join(tmpdir(),'yunji-build-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 await mkdir(join(dir,'assets'));
 const artwork=['brand/home-apron.webp','brand/apron.webp','sky.jpg','brand/yunji-192.png','brand/yunji-512.png','brand/yunji-maskable.png'];
 const files=artwork.map(name=>({path:'assets/'+name,bytes:1,sha256:hash('x')}));
 const plugin=offlineBuild(undefined,{files});
 plugin.configResolved({root:fileURLToPath(new URL('../',import.meta.url)),base:'/',publicDir:join(dir,'public')});
 await mkdir(join(dir,'public/assets'),{recursive:true});
 async function build(code){
  const entry=join(dir,'index.html');
  await writeFile(entry,'<html lang="zh-CN"><script src="/assets/main.js"></script></html>');
  await writeFile(join(dir,'assets/main.js'),code);
  await plugin.writeBundle({dir},{html:{fileName:'index.html'},main:{fileName:'assets/main.js'}});
  const html=await readFile(entry,'utf8');
  const id=html.match(/data-build="([0-9a-f]{12})"/)?.[1];
  assert.ok(id);
  const sw=await readFile(join(dir,'sw.js'),'utf8');
  const release=JSON.parse(sw.slice('const release='.length,sw.indexOf(';')));
  const manifest=await readFile(join(dir,release.index),'utf8');
  assert.equal(hash(manifest),release.hash);
  assert.deepEqual(JSON.parse(manifest).files['index.html'],[Buffer.byteLength(html),hash(html)]);
  return id;
 }
 const initial=await build('start()');
 await writeFile(join(dir,'AGENTS.md'),'Documentation only');
 assert.equal(await build('start()'),initial);
 assert.notEqual(await build('changed()'),initial);
});
