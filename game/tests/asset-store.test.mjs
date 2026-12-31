import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,readdir,stat,rm,symlink,rename} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createServer} from 'node:http';
import {digest,hashFile,packDigest,validateLock,materialize,verifyLocal,downloadVerified,safePath,preparePublic,routesFor,writeLock,editPack} from '../../ops/asset-store.mjs';
const record=(path,body)=>({path,bytes:Buffer.byteLength(body),sha256:digest(body)});
const makeLock=files=>({version:1,origin:'https://assets.example.test/flight',bucket:'oss://test-assets/flight',packs:[{prefix:'assets/cities/test/',sha256:packDigest(files),files}]});
async function fixture(fn){const dir=await mkdtemp(join(tmpdir(),'pilot-oss-'));try{await mkdir(join(dir,'game/src'),{recursive:true});await mkdir(join(dir,'public/assets/cities/test'),{recursive:true});await fn(dir);}finally{await rm(dir,{recursive:true,force:true});}}
test('immutable packs reject changed identities, duplicate destinations and escaped file paths',()=>{
 const lock=makeLock([record('data.json','known')]);assert.equal(validateLock(lock),lock);const corrupt=structuredClone(lock);corrupt.packs[0].files[0].bytes++;assert.throws(()=>validateLock(corrupt),/identity/);
 for(const p of ['../escape','/absolute','a/../../secret','a\\b','a//b'])assert.throws(()=>safePath('/tmp/base',p),/Invalid/);
 const duplicate=structuredClone(lock);duplicate.packs.push(duplicate.packs[0]);assert.throws(()=>validateLock(duplicate));
});
test('offline materialization is byte exact, survives an independent checkout, and protects local edits',()=>fixture(async dir=>{
 const body='pinned scenery',lock=makeLock([record('data.json',body)]),file=join(dir,'public/assets/cities/test/data.json'),cache=join(dir,'cache');await writeFile(file,body);await writeLock(dir,lock);
 const first=await materialize({directory:dir,cache,offline:true});assert.equal(first.fetched,0);assert.equal(await readFile(file,'utf8'),body);assert.equal((await verifyLocal({directory:dir})).files,1);
 await rm(file);await materialize({directory:dir,cache,offline:true});assert.equal(await readFile(file,'utf8'),body);
 await editPack({directory:dir,group:'cities/test'});await writeFile(file,'edited');
 assert.equal(await readFile(join(cache,'objects',lock.packs[0].files[0].sha256),'utf8'),body);await assert.rejects(materialize({directory:dir,cache,offline:true}),/edited asset/);assert.equal(await readFile(file,'utf8'),'edited');
}));
test('missing offline data fails explicitly without fetching or leaving incomplete targets',()=>fixture(async dir=>{
 const lock=makeLock([record('absent.bin','missing')]);await assert.rejects(materialize({directory:dir,cache:join(dir,'cache'),lock,offline:true}),/Asset operation failed/);await assert.rejects(stat(join(dir,'public/assets/cities/test/absent.bin')),/ENOENT/);
}));
async function withDownloadServer(handler,run){
 const dir=await mkdtemp(join(tmpdir(),'pilot-stream-')),server=createServer(handler);
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 try{await run('http://127.0.0.1:'+server.address().port,dir,join(dir,'download'));}
 finally{server.closeAllConnections();await new Promise(ok=>server.close(ok));await rm(dir,{recursive:true,force:true});}
}

test('completed invalid downloads and permanent failures stop immediately and preserve the target',async t=>{
 const warnings=t.mock.method(console,'warn',()=>{}),requests=[];
 await withDownloadServer((req,res)=>{
  requests.push(req.url);
  switch(req.url){
   case '/short':res.end('bad');return;
   case '/long':res.end('too many bytes');return;
   case '/corrupt':res.end('tampered');return;
   case '/invalid':res.writeHead(302,{Location:'http://['});res.end();return;
   case '/denied':res.writeHead(403);res.end();return;
   case '/missing':res.writeHead(404);res.end();return;
   default:res.end('complete');
  }
 },async(origin,dir,target)=>{
  const item=record('download','complete');
  await downloadVerified(origin+'/good',target,item);
  for(const [path,reason] of [['/short',/size mismatch/],['/long',/exceeds recorded size/],['/corrupt',/checksum mismatch/],
   ['/denied',/HTTP 403/],['/missing',/HTTP 404/],['/invalid',/ERR_INVALID_URL/]]){
   await assert.rejects(downloadVerified(origin+path,target,item),reason);
   assert.equal(requests.filter(x=>x===path).length,1);
   assert.equal(await readFile(target,'utf8'),'complete');
   assert.deepEqual(await readdir(dir),['download']);
  }
  await mkdir(join(dir,'folder'));
  await assert.rejects(downloadVerified(origin+'/local',join(dir,'folder'),item),/EISDIR/);
  assert.equal(requests.filter(x=>x==='/local').length,1);
  assert.deepEqual((await readdir(dir)).sort(),['download','folder']);
  assert.equal(warnings.mock.callCount(),7);
  for(const call of warnings.mock.calls)assert.match(call.arguments[0],/download attempt 1\/4/);
 });
});

test('build staging excludes OSS payloads and historical bundles, preserving small source media',()=>fixture(async dir=>{
 const lock=makeLock([record('data.json','city')]);await writeLock(dir,lock);await writeFile(join(dir,'public/assets/cities/test/data.json'),'city');await writeFile(join(dir,'public/assets/index-old.js'),'old bundle');await writeFile(join(dir,'public/assets/sky.jpg'),'sky');
 await rename(join(dir,'public/assets/cities'),join(dir,'external-cities'));await symlink(join(dir,'external-cities'),join(dir,'public/assets/cities'),'dir');
 const output=await preparePublic({directory:dir});assert.equal(await readFile(join(output,'assets/sky.jpg'),'utf8'),'sky');await assert.rejects(stat(join(output,'assets/index-old.js')),/ENOENT/);await assert.rejects(stat(join(output,'assets/cities/test/data.json')),/ENOENT/);
 assert.equal(routesFor(lock).packs[0].path,'packs/cities/test/'+lock.packs[0].sha256+'/');
 await preparePublic({directory:dir,includePacks:true});assert.equal(await readFile(join(output,'assets/cities/test/data.json'),'utf8'),'city');await assert.rejects(stat(join(output,'assets/index-old.js')),/ENOENT/);
}));

test('local pack staging matches runtime versioned URLs and rejects corrupt data or unsafe namespaces',()=>fixture(async dir=>{
 const {resolveAssetUrl}=await import('../src/urls.js');
 const lock=makeLock([record('data.json','current city')]);await writeLock(dir,lock);await writeFile(join(dir,'public/assets/cities/test/data.json'),'current city');await writeFile(join(dir,'public/assets/sky.jpg'),'sky');
 const output=await preparePublic({directory:dir,localPackBase:'/_flight-assets/'}),url=resolveAssetUrl('assets/cities/test/data.json','/','/_flight-assets/',routesFor(lock).packs);
 assert.equal(await readFile(join(output,url),'utf8'),'current city');assert.equal(await readFile(join(output,'assets/sky.jpg'),'utf8'),'sky');await assert.rejects(stat(join(output,'assets/cities/test/data.json')),/ENOENT/);
 for(const localPackBase of ['/','//cdn.test','/a/../b','/a//b','/a?x','/a\\b'])await assert.rejects(preparePublic({directory:dir,localPackBase}),/Invalid local pack namespace/);
 await assert.rejects(preparePublic({directory:dir,includePacks:true,localPackBase:'/_flight-assets'}),/Invalid local pack namespace/);
 await writeFile(join(dir,'public/assets/cities/test/data.json'),'corrupt');await assert.rejects(preparePublic({directory:dir,localPackBase:'/_flight-assets'}),/Local pack checksum mismatch/);
}));

test('frozen deployment collection requires exact versioned pack bytes and forbids legacy aliases',()=>fixture(async dir=>{
 const {spawnSync}=await import('node:child_process');const lock=makeLock([record('data.json','current city')]);await writeLock(dir,lock);
 const source=join(dir,'build'),asset='assets/cities/test/data.json',versioned='_flight-assets/packs/cities/test/'+lock.packs[0].sha256+'/data.json';
 for(const path of ['index.html','aircraft-review.html','assets/aircraft/skyline-a330-uv1.glb','assets/aircraft/skyline-a330-uv1-v2.glb','assets/aircraft/skyline-a330-uv1-v3.glb','assets/aircraft/skyline-a330-342-uv1.glb','assets/aircraft/skyline-a330-342-uv1-v2.glb','assets/aircraft/skyline-a330-342-uv1-v3.glb']){await mkdir(join(source,path,'..'),{recursive:true});await writeFile(join(source,path),'fixture');}
 const collect=name=>spawnSync(process.execPath,[new URL('../../.workbench/local-static-deploy.mjs',import.meta.url).pathname,'collect','build'],{cwd:dir,encoding:'utf8',env:{...process.env,WORKBENCH_SOURCE_DIR:dir,WORKBENCH_ARTIFACT_DIR:join(dir,name),WORKBENCH_DEPLOYMENT_MANIFEST:join(dir,'deployment.json'),VITE_ASSET_ORIGIN:'/_flight-assets'}});
 await mkdir(join(source,asset,'..'),{recursive:true});await writeFile(join(source,asset),'old city');let result=collect('missing');assert.equal(result.status,1);assert.match(result.stderr,/Missing versioned local asset/);
 await mkdir(join(source,versioned,'..'),{recursive:true});await rename(join(source,asset),join(source,versioned));await writeFile(join(source,versioned),'current city');result=collect('valid');assert.equal(result.status,0,result.stderr);const inventory=JSON.parse(await readFile(join(dir,'valid/files.json'),'utf8'));assert.equal(inventory.find(x=>x.path===versioned).sha256,lock.packs[0].files[0].sha256);
 await writeFile(join(source,asset),'old city');result=collect('alias');assert.equal(result.status,1);assert.match(result.stderr,/Unversioned pack alias/);await rm(join(source,asset));
 await writeFile(join(source,versioned),'corrupt city');result=collect('corrupt');assert.equal(result.status,1);assert.match(result.stderr,/Local pack hash mismatch/);
}));

test('checked-in runtime routes exactly match the pinned asset catalogue',async()=>{
 const {readLock}=await import('../../ops/asset-store.mjs');
 const release=(await import('../src/asset-packs.js')).default;
 assert.deepEqual(release,routesFor(await readLock()));
});

test('release checks reject missing or mismatched public verification receipts',async()=>{
 const {checkPublished,packProof}=await import('../../ops/asset-store.mjs');
 let mode='valid';const lock=makeLock([record('data.json','release')]);
 const server=createServer((req,res)=>{if(mode==='missing'){res.statusCode=404;res.end();}else res.end(JSON.stringify({...packProof(lock.packs[0]),...(mode==='wrong'?{bytes:0}:{})}));});
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));lock.origin='http://127.0.0.1:'+server.address().port;
 try{assert.deepEqual(await checkPublished({lock}),{verifiedPacks:1});mode='wrong';await assert.rejects(checkPublished({lock}),/Asset operation failed/);mode='missing';await assert.rejects(checkPublished({lock}),/Asset operation failed/);}finally{await new Promise(ok=>server.close(ok));}
});

test('switching pinned versions reuses immutable cache links without losing detached edits',()=>fixture(async dir=>{
 const cache=join(dir,'cache'),file=join(dir,'public/assets/cities/test/data.json');
 const a=makeLock([record('data.json','old version')]),b=makeLock([record('data.json','new version')]);
 await writeFile(file,'old version');await materialize({directory:dir,cache,lock:a,offline:true});
 await writeFile(join(cache,'objects',b.packs[0].files[0].sha256),'new version');
 await materialize({directory:dir,cache,lock:b,offline:true});assert.equal(await readFile(file,'utf8'),'new version');
 await materialize({directory:dir,cache,lock:a,offline:true});assert.equal(await readFile(file,'utf8'),'old version');
 await editPack({directory:dir,lock:a,group:'cities/test'});await writeFile(file,'local edits');
 await assert.rejects(materialize({directory:dir,cache,lock:b,offline:true}),/edited asset/);assert.equal(await readFile(file,'utf8'),'local edits');
}));

test('run-local validation hashes a physical object once while checking every logical path',()=>fixture(async dir=>{
 const {AssetValidationContext}=await import('../../ops/asset-store.mjs');
 const body='one immutable object',lock=makeLock([record('one',body),record('two',body)]),cache=join(dir,'cache');
 await mkdir(join(cache,'objects'),{recursive:true});await writeFile(join(cache,'objects',digest(body)),body);
 const context=new AssetValidationContext();await materialize({directory:dir,lock,cache,offline:true,context});await verifyLocal({directory:dir,lock,context});await verifyLocal({directory:dir,lock,context});
 assert.equal(context.metrics.hashes,1);assert(context.metrics.paths>=5);assert(context.metrics.hits>=4);
 await rm(join(dir,'public/assets/cities/test/two'));await assert.rejects(verifyLocal({directory:dir,lock,context}),/Asset operation failed/);
}));
test('same-length edits with restored mtime, truncation and replacement cannot reuse a previous digest',()=>fixture(async dir=>{
 const {AssetValidationContext}=await import('../../ops/asset-store.mjs');const {utimes}=await import('node:fs/promises');
 const file=join(dir,'public/assets/cities/test/data'),lock=makeLock([record('data','original')]),context=new AssetValidationContext();
 await writeFile(file,'original');await verifyLocal({directory:dir,lock,context});const before=await stat(file);
 await writeFile(file,'modified');await utimes(file,before.atime,before.mtime);await assert.rejects(verifyLocal({directory:dir,lock,context}),/Asset operation failed/);
 await writeFile(file,'original');await verifyLocal({directory:dir,lock,context});
 await writeFile(file,'short');await assert.rejects(verifyLocal({directory:dir,lock,context}),/Asset operation failed/);
 await writeFile(file+'.new','modified');await rename(file+'.new',file);await assert.rejects(verifyLocal({directory:dir,lock,context}),/Asset operation failed/);
}));
test('symlink and parent-directory redirection cannot hide corrupt bytes behind an unchanged lock',()=>fixture(async dir=>{
 const {AssetValidationContext}=await import('../../ops/asset-store.mjs');const lock=makeLock([record('link','good')]),base=join(dir,'public/assets/cities/test'),context=new AssetValidationContext();
 await writeFile(join(dir,'good'),'good');await writeFile(join(dir,'bad'),'evil');await symlink(join(dir,'good'),join(base,'link'));await verifyLocal({directory:dir,lock,context});
 await rm(join(base,'link'));await symlink(join(dir,'bad'),join(base,'link'));await assert.rejects(verifyLocal({directory:dir,lock,context}),/Asset operation failed/);
 await rm(join(base,'link'));await symlink(join(dir,'good'),join(base,'link'));await verifyLocal({directory:dir,lock,context});
 await rename(base,base+'-old');await mkdir(base+'-new');await writeFile(join(base+'-new','link'),'evil');await symlink(base+'-new',base,'dir');await assert.rejects(verifyLocal({directory:dir,lock,context}),/Asset operation failed/);
}));
test('independent invocations re-read cache objects; corrupt objects never produce an offline pass',()=>fixture(async dir=>{
 const {AssetValidationContext}=await import('../../ops/asset-store.mjs');const body='cached',lock=makeLock([record('data',body)]),file=join(dir,'public/assets/cities/test/data'),cache=join(dir,'cache');
 await writeFile(file,body);const first=new AssetValidationContext();await materialize({directory:dir,lock,cache,offline:true,context:first});
 const second=new AssetValidationContext();await verifyLocal({directory:dir,lock,context:second});assert.equal(second.metrics.hashes,1);
 await writeFile(join(cache,'objects',digest(body)),'broken');await assert.rejects(verifyLocal({directory:dir,lock,context:first}),/Asset operation failed/);await assert.rejects(materialize({directory:dir,lock,cache,offline:true}),/Asset operation failed/);
}));
test('a failed asset verification is never cached as success after a repair',()=>fixture(async dir=>{
 const {AssetValidationContext}=await import('../../ops/asset-store.mjs');const lock=makeLock([record('data','good')]),file=join(dir,'public/assets/cities/test/data'),context=new AssetValidationContext();
 await writeFile(file,'evil');await assert.rejects(verifyLocal({directory:dir,lock,context}),/Asset operation failed/);await writeFile(file,'good');await verifyLocal({directory:dir,lock,context});
 assert.equal(context.metrics.hashes,2);
}));

test('streamed downloads survive backpressure and retry transient HTTP and connection failures',async t=>{
 const warnings=t.mock.method(console,'warn',()=>{});
 const body=Buffer.alloc(2*1024*1024,71),item=record('download',body);
 let requests=0,loops=0;
 await withDownloadServer((req,res)=>{
  assert.equal(req.headers['accept-encoding'],'identity');
  if(req.url==='/redirect'){res.writeHead(302,{Location:'/large'});res.end();return;}
  if(req.url==='/loop'){loops++;res.writeHead(302,{Location:'/loop'});res.end();return;}
  if(++requests===1){res.destroy();return;}
  if(requests===2){res.writeHead(503);res.end();return;}
  res.writeHead(200,{'Content-Length':body.length,Connection:'close'});res.end(body);
 },async(origin,dir,target)=>{
  await downloadVerified(origin+'/redirect',target,item);
  assert.equal(requests,3);
  assert.match(warnings.mock.calls[0].arguments[0],/1\/4: ECONNRESET/);
  assert.match(warnings.mock.calls[1].arguments[0],/2\/4: Asset HTTP 503/);
  await assert.rejects(downloadVerified(origin+'/loop',target,item),/redirects/);
  assert.equal(loops,6);
  assert.equal((await stat(target)).size,item.bytes);
  assert.equal(await hashFile(target),item.sha256);
  assert.deepEqual(await readdir(dir),['download']);
 });
});

test('a request timeout retries within the shared deadline',async t=>{
 // Trigger the timeout after the server has observed the first request.
 const controller=new AbortController();
 const signals=t.mock.method(AbortSignal,'timeout');
 signals.mock.mockImplementationOnce(()=>controller.signal);
 const warnings=t.mock.method(console,'warn',()=>{});
 let requests=0,elapsed=0;
 t.mock.method(performance,'now',()=>elapsed);
 await withDownloadServer((req,res)=>{
  if(++requests===1){elapsed=240000;controller.abort();return;}
  res.end('ok');
 },async(origin,dir,target)=>{
  await downloadVerified(origin,target,record('download','ok'));
  assert.equal(requests,2);
  assert.equal(signals.mock.calls[0].arguments[0],240000);
  assert.equal(signals.mock.calls[1].arguments[0],60000);
  assert.match(warnings.mock.calls[0].arguments[0],/1\/4: ETIMEDOUT/);
  assert.equal(await readFile(target,'utf8'),'ok');
 });
});

test('an exhausted download budget stops before another backoff and preserves the cause',async t=>{
 let requests=0,elapsed=0;
 t.mock.method(performance,'now',()=>elapsed);
 await withDownloadServer((req,res)=>{
  elapsed=++requests===1?240000:299900;
  res.writeHead(429);res.end();
 },async(origin,dir,target)=>{
  await assert.rejects(downloadVerified(origin,target,record('download','ok')),error=>error.cause.statusCode===429);
  assert.equal(requests,2);
  assert.deepEqual(await readdir(dir),[]);
 });
});

test('interrupted bodies retry with fresh files, clean up each attempt and preserve the last good target',async t=>{
 const warnings=t.mock.method(console,'warn',()=>{});
 const item=record('download','complete'),partials=[];
 let directory,requests=0;
 await withDownloadServer(async(req,res)=>{
  requests++;
  if(req.url==='/recover'&&requests===2){res.end('complete');return;}
  res.writeHead(200,{'Content-Length':item.bytes});res.write('part');
  // Wait until the prefix has reached disk before resetting the connection.
  try{
   const files=(await readdir(directory)).filter(name=>name.includes('.partial-'));
   assert.equal(files.length,1);
   partials.push(files[0]);
   const file=join(directory,files[0]);
   for(let i=0;i<100&&(await stat(file)).size===0;i++)await new Promise(ok=>setTimeout(ok,5));
   assert.equal(await readFile(file,'utf8'),'part');
  }finally{res.destroy();}
 },async(origin,dir,target)=>{
  directory=dir;
  await downloadVerified(origin+'/recover',target,item);
  assert.equal(requests,2);
  assert.equal(await readFile(target,'utf8'),'complete');
  requests=0;warnings.mock.resetCalls();
  await assert.rejects(downloadVerified(origin+'/interrupted',target,item),error=>{
   assert.match(error.message,/download attempt 4\/4/);
   assert.match(error.cause.code,/ECONNRESET|ERR_STREAM_PREMATURE_CLOSE/);
   return true;
  });
  assert.equal(requests,4);
  assert.equal(new Set(partials).size,5);
  assert.equal(warnings.mock.callCount(),4);
  for(const [i,call] of warnings.mock.calls.entries())assert.ok(call.arguments[0].includes('attempt '+(i+1)+'/4'));
  assert.equal(await readFile(target,'utf8'),'complete');
  assert.deepEqual(await readdir(dir),['download']);
 });
});

test('radio publication selects only missing delta receipts and rejects invalid proofs',async t=>{
 const {pendingRadioPacks}=await import('../../ops/publish-radio-packs.mjs');
 const {packProof}=await import('../../ops/asset-store.mjs');
 const lock=makeLock([record('map.bin','city')]);
 const radio=name=>({...makeLock([record('take.mp3',name)]).packs[0],prefix:'assets/radio/'+name+'/',baseSha256:digest('base')});
 const existing=radio('existing'),missing=radio('missing');
 lock.packs.push(existing,missing);
 let status=403;
 const fetch=t.mock.method(globalThis,'fetch',async url=>{
  if(url.includes(existing.sha256))return Response.json(packProof(existing));
  assert.ok(url.includes(missing.sha256));
  return status===200?Response.json(packProof(existing)):new Response(null,{status});
 });
 assert.deepEqual((await pendingRadioPacks(lock)).packs,[missing]);
 assert.equal(fetch.mock.callCount(),2);
 status=404;
 assert.deepEqual((await pendingRadioPacks(lock)).packs,[missing]);
 for(status of [200,503]){
  await assert.rejects(pendingRadioPacks(lock),error=>error.errors.some(e=>/Invalid remote asset receipt|HTTP 503/.test(e.message)));
 }
});

test('a transient OSS connection timeout retries the same read',async t=>{
 const {fetchOSS}=await import('../../ops/lib/oss-fetch.mjs');
 const request=t.mock.method(globalThis,'fetch',async()=>new Response('verified'));
 request.mock.mockImplementationOnce(async()=>{
  throw new TypeError('fetch failed',{cause:{code:'UND_ERR_CONNECT_TIMEOUT'}});
 });
 const url='https://assets.example.test/verified/test.json';
 assert.equal(await (await fetchOSS(url)).text(),'verified');
 assert.deepEqual(request.mock.calls.map(call=>call.arguments[0]),[url,url]);
});

test('asset receipt binds file identity, expected digest and preparation inputs',()=>fixture(async dir=>{
 const {AssetValidationContext}=await import('../../ops/asset-store.mjs');
 const {receipt,seal}=await import('../../ops/lib/local-site.mjs');
 const {utimes}=await import('node:fs/promises');
 const path=join(dir,'object'),proof=join(dir,'verified'),file=record('object','original');
 await writeFile(path,'original');
 const initial=new AssetValidationContext();
 await initial.verify(path,file);
 await seal(proof,'inputs',[...initial.verified.keys()]);
 assert.equal((await receipt(proof,'other-tool')).reason,'inputs changed');
 const reused=new AssetValidationContext();
 assert(reused.restore((await receipt(proof,'inputs')).value));
 await reused.verify(path,file);
 assert.equal(reused.metrics.bytes,0);
 await assert.rejects(reused.verify(path,record('object','modified')),/checksum/);
 const time=(await stat(path)).mtime;
 await writeFile(path,'tampered');await utimes(path,time,time);
 await assert.rejects(reused.verify(path,file),/checksum/);
 const altered=JSON.parse(await readFile(proof,'utf8'));altered.value.push('bad');
 await writeFile(proof,JSON.stringify(altered));
 assert.equal((await receipt(proof,'inputs')).reason,'checksum mismatch');
 await writeFile(proof,'{');
 assert.equal((await receipt(proof,'inputs')).reason,'invalid JSON');
}));

test('failed collection and publish cannot mark a partial release ready; frozen bytes can roll back',()=>fixture(async dir=>{
 const {spawnSync}=await import('node:child_process');
 const {copyFile,lstat}=await import('node:fs/promises');
 const {seal}=await import('../../ops/lib/local-site.mjs');
 const script=join(dir,'frozen.mjs'),marker=join(dir,'version.json'),artifact=join(dir,'artifact');
 await copyFile(new URL('../../.workbench/local-static-deploy.mjs',import.meta.url),script);
 const src=join(dir,'source'),build=join(src,'client'),site=join(artifact,'site');
 const run=(phase,target)=>spawnSync(process.execPath,[script,phase,target],{cwd:dir,encoding:'utf8',env:{
  ...process.env,WORKBENCH_SOURCE_DIR:src,WORKBENCH_ARTIFACT_DIR:artifact,WORKBENCH_DEPLOYMENT_MANIFEST:marker,
  PILOT_LOCAL_BUILD:'1',VITE_ASSET_ORIGIN:'/_flight-assets',
 }});
 const files=[record('data.bin','pack')],lock=makeLock(files);
 await mkdir(join(src,'game/src'),{recursive:true});await writeLock(src,lock);
 const pack='_flight-assets/packs/cities/test/'+lock.packs[0].sha256+'/data.bin';
 const entries=[record(pack,'pack'),record('index.html','entry'),record('aircraft-review.html','review'),
  ...['uv1','uv1-v2','uv1-v3','342-uv1','342-uv1-v2','342-uv1-v3'].map(id=>record('assets/aircraft/skyline-a330-'+id+'.glb','model'))];
 for(const file of entries){
  const path=join(build,file.path);await mkdir(join(path,'..'),{recursive:true});
  if(file.path===pack){await writeFile(join(src,'pack'),'pack');await symlink(join(src,'pack'),path);}
  else await writeFile(path,file.path==='index.html'?'entry':file.path.endsWith('.html')?'review':'model');
 }
 const list=join(artifact,'files.json');
 const metrics=result=>JSON.parse(result.stdout.split('\n').find(line=>line.startsWith('PILOT_STAGE ')).slice(12));
 await seal(join(src,'.cache/local-deploy/checked.json'),'checked-site',entries);
 await writeFile(join(build,'index.html'),'wrong');
 assert.match(run('collect','client').stderr,/checksum mismatch/);
 await assert.rejects(stat(list),/ENOENT/);
 await writeFile(join(build,'index.html'),'entry');
 const result=run('collect','client');assert.equal(result.status,0,result.stderr);
 assert((await lstat(join(site,pack))).isFile());
 assert.notEqual((await stat(join(site,pack))).ino,(await stat(join(src,'pack'))).ino);
 await writeFile(join(site,pack),'oops');
 const retry=run('collect','client');
 assert.equal(retry.status,0,retry.stderr);
 assert(metrics(retry).reusedBytes>0);
 assert.equal(metrics(retry).copiedBytes+metrics(retry).clonedBytes,4);
 assert.equal(await readFile(join(site,pack),'utf8'),'pack');
 await rm(src,{recursive:true});
 const version=target=>readFile(join(dir,target,'.workbench-deployment.json'),'utf8');
 await writeFile(marker,'{"id":1}');
 const published=run('publish','live');assert.equal(published.status,0,published.stderr);
 assert.equal(await version('live'),'{"id":1}');
 assert.notEqual((await stat(join(site,pack))).ino,(await stat(join(dir,'live',pack))).ino);
 await writeFile(join(artifact,'frozen-identities.json'),'{');
 await writeFile(join(dir,'live',pack),'oops');
 const resumed=run('publish','live');
 assert.equal(resumed.status,0,resumed.stderr);
 assert(metrics(resumed).reusedBytes>0);
 assert.equal(await readFile(join(dir,'live',pack),'utf8'),'pack');
 const inventory=await readFile(list,'utf8');
 await writeFile(list,inventory.replace('index.html','../outside'));
 assert.match(run('publish','invalid').stderr,/Invalid path/);
 await writeFile(list,inventory);await writeFile(join(site,pack),'oops');
 assert.match(run('publish','incomplete').stderr,/checksum mismatch/);
 await assert.rejects(version('incomplete'),/ENOENT/);
 await assert.rejects(stat(join(dir,'incomplete/index.html')),/ENOENT/);
 assert.equal(await readFile(join(dir,'live',pack),'utf8'),'pack');
 assert.equal(await version('live'),'{"id":1}');
 await writeFile(join(site,pack),'pack');await writeFile(marker,'{"id":2}');
 const rollback=run('publish','rollback');assert.equal(rollback.status,0,rollback.stderr);
 assert.equal(await version('rollback'),'{"id":2}');
 assert.equal(await readFile(join(dir,'rollback',pack),'utf8'),'pack');
}));

test('local site independently rebuilds invalid public, Vite and adapter results',()=>fixture(async root=>{
 const {LocalSite}=await import('../../ops/lib/local-site.mjs');
 const {CheckContext}=await import('../../ops/lib/check-context.mjs');
 const {copyFile}=await import('node:fs/promises');
 const lock=makeLock([record('data','city')]);
 await writeLock(root,lock);
 const put=async(path,data)=>{
  await mkdir(join(root,path,'..'),{recursive:true});
  await writeFile(join(root,path),data);
 };
 await put('game/package.json','{"type":"module"}');
 const tool='game/node_modules/vite/dist/node/index.js';
 await put(tool,'export const loadEnv=()=>({})');
 await put('public/assets/cities/test/data','city');
 await put('public/assets/small.svg','small');
 await put('game/index.html','entry');
 await put('game/worker/index.js','worker');
 await put('game/.openai/hosting.json','{}');
 let builds=0,adapters=0;
 const build=async(fail=false)=>{
  const site=new LocalSite(new CheckContext(root));
  await site.start();
  await site.build({base:'/'},async()=>{
   builds++;
   if(fail)throw Error('interrupted');
   await put('game/dist/client/index.html','built');
   await copyFile(join(root,'game/.asset-public/assets/small.svg'),join(root,'game/dist/client/small.svg'));
  },async()=>{
   adapters++;
   await put('game/dist/server/index.js','worker');
   await put('game/dist/.openai/hosting.json','{}');
  });
 };
 await build();await build();
 assert.equal(builds,1);assert.equal(adapters,1);
 await put('game/dist/server/index.js','broken');await build();
 assert.equal(builds,1);assert.equal(adapters,2);
 await put('game/.asset-public/assets/small.svg','wrong');await build();
 assert.equal(await readFile(join(root,'game/.asset-public/assets/small.svg'),'utf8'),'small');
 assert.equal(builds,1);
 await put('game/dist/client/index.html','wrong');await build();
 assert.equal(builds,2);
 await put('game/index.html','other');await assert.rejects(build(true),/interrupted/);await build();
 assert.equal(builds,4);
 await put('game/src/untracked.js','export default 1');await build();
 await put(tool,'export const loadEnv=()=>({}) // version 2');await build();
 await put('game/.env.production','VITE_INPUT=2');await build();
 assert.equal(builds,7);
 await put('.cache/local-deploy/vite.json','{');await build();assert.equal(builds,8);
 await put('public/assets/small.svg','newer');await build();
 assert.equal(await readFile(join(root,'game/dist/client/small.svg'),'utf8'),'newer');
 assert.equal(builds,9);
}));


test('local deployment reuses only matching successful checks and intact frozen clients across checkouts',()=>fixture(async first=>fixture(async second=>{
 const {LocalSite}=await import('../../ops/lib/local-site.mjs');
 const {CheckContext}=await import('../../ops/lib/check-context.mjs');
 const {copyFile}=await import('node:fs/promises');
 const lock=makeLock([record('data','city')]);
 const prior=join(first,'artifact'),next=join(second,'artifact');
 for(const root of [first,second]){
  await writeLock(root,lock);
  await writeFile(join(root,'public/assets/cities/test/data'),'city');
  await writeFile(join(root,'game/index.html'),'entry');
  await symlink(join(root,'game/index.html'),join(root,'game/alias.html'));
  await writeFile(join(root,'ops/check-regional-traffic.mjs'),"import '../game/src/logic.js';");
  await writeFile(join(root,'game/src/logic.js'),'export const value=1;');
 }
 const city='ops/check-jfk-city-data.mjs',road='ops/check-regional-traffic.mjs';
 const calls=[];
 async function build(root,project='test',fail=false){
  const env={WORKBENCH_PROJECT_ID:project,...(root===first?
   {WORKBENCH_ARTIFACT_DIR:prior,WORKBENCH_DEPLOYMENT_ID:'one'}:
   {WORKBENCH_ARTIFACT_DIR:next,WORKBENCH_DEPLOYMENT_ID:'two',WORKBENCH_PREVIOUS_ARTIFACT_DIR:prior,WORKBENCH_PREVIOUS_DEPLOYMENT_ID:'one'})};
  const site=new LocalSite(new CheckContext(root),env);
  await site.start();
  for(const script of [city,road,'unknown']){
   await site.check({script,outputs:[]},async()=>{
    calls.push(script);
    if(fail)throw Error('failed check');
   });
  }
  await site.build({base:'/'},async()=>{
   calls.push('vite');
   await mkdir(site.client,{recursive:true});
   await writeFile(join(site.client,'index.html'),'built');
  },async()=>{
   for(const dir of ['server','.openai'])await mkdir(join(site.dist,dir),{recursive:true});
  });
  await site.finish();
  return calls.splice(0);
 }
 await assert.rejects(build(first,'test',true),/failed check/);
 await assert.rejects(readFile(join(prior,'local-build.json')),{code:'ENOENT'});
 calls.length=0;
 assert.deepEqual(await build(first),[city,road,'unknown','vite']);
 const frozen=join(prior,'site/index.html');
 await mkdir(join(prior,'site/_flight-assets'),{recursive:true});
 await copyFile(join(first,'game/dist/client/index.html'),frozen);
 const prefixes=['npm_config_prefix','npm_config_global_prefix','npm_config_globalconfig','npm_config_global_ignore_file'];
 const saved=prefixes.map(key=>process.env[key]);
 try{
  for(const root of [first,second]){
   for(const key of prefixes)process.env[key]=join(root,'game',key);
   const calls=await build(root);
   if(root===second)assert.deepEqual(calls,['unknown']);
  }
  process.env.npm_config_prefix='/different/toolchain';
  assert.deepEqual(await build(second),[city,road,'unknown','vite']);
 }finally{
  prefixes.forEach((key,i)=>{if(saved[i]===undefined)delete process.env[key];else process.env[key]=saved[i];});
 }
 await build(first);
 assert.deepEqual(await build(second),['unknown']);
 const client=join(second,'game/dist/client/index.html');
 await writeFile(client,'corrupt');
 assert.equal(await readFile(frozen,'utf8'),'built');
 await writeFile(frozen,'bad');
 assert.deepEqual(await build(second),['unknown','vite']);
 await mkdir(join(second,'game/node_modules/three'),{recursive:true});
 await writeFile(join(second,'game/node_modules/three/index.js'),'export const version=2;');
 assert.deepEqual(await build(second),[road,'unknown','vite']);
 await writeFile(join(second,'game/src/menu.js'),'unrelated');
 await rm(join(second,'game/node_modules/three'),{recursive:true});
 assert.deepEqual(await build(second),['unknown','vite']);
 await writeFile(join(second,'game/src/logic.js'),'export const value=2;');
 assert.deepEqual(await build(second),[road,'unknown','vite']);
 assert.deepEqual(await build(second,'other'),[city,road,'unknown']);
 await writeFile(join(second,'public/assets/local.json'),'{}');
 assert.deepEqual(await build(second),[city,road,'unknown','vite']);
 await writeFile(join(prior,'local-build.json'),'{');
 await rm(join(second,'public/assets/local.json'));
 await rm(join(second,'game/src/menu.js'));
 await writeFile(join(second,'game/src/logic.js'),'export const value=1;');
 assert.deepEqual(await build(second),[city,road,'unknown','vite']);
})));

test('a reclaimed legacy QA object can be replaced without accepting an arbitrary dangling link',()=>fixture(async dir=>{
 const file=record('data','known'),cache=join(dir,'cache'),lock=makeLock([file]);
 await mkdir(join(cache,'objects'),{recursive:true});
 await writeFile(join(cache,'objects',file.sha256),'known');
 const path=join(dir,'public/assets/cities/test/data');
 await symlink(join(dir,'qa/runs/00000000-0000-0000-0000-000000000000/asset-cache/objects',file.sha256),path);
 await materialize({directory:dir,cache,lock,offline:true});
 assert.equal(await readFile(path,'utf8'),'known');
 await rm(path);await symlink(join(dir,'unmanaged'),path);
 await assert.rejects(materialize({directory:dir,cache,lock,offline:true}),/edited asset/);
}));

test('a linked checkout hands verified objects to the local builder without a second copy or hash',()=>fixture(async dir=>{
 const {cacheFor,pullAssets}=await import('../../ops/asset-store.mjs');
 const {CheckContext}=await import('../../ops/lib/check-context.mjs');
 const {LocalSite}=await import('../../ops/lib/local-site.mjs');
 const {readlink,utimes}=await import('node:fs/promises');
 await writeFile(join(dir,'.git'),'gitdir: /workbench-git');
 const cache=join(dir,'.cache/local-deploy'),name=join(dir,'public/assets/cities/test/data');
 assert.equal(cacheFor(dir,''),cache);
 assert.equal(cacheFor(dir,join(dir,'override')),join(dir,'override'));
 const body='warm worktree',lock=makeLock([record('data',body),record('copy',body)]);
 await writeLock(dir,lock);
 await writeFile(name,body);
 await writeFile(join(dir,'public/assets/cities/test/copy'),body);
 const pull=()=>pullAssets({directory:dir,cache,offline:true});
 assert.equal((await pull()).fetched,0);
 const object=join(cache,'objects',digest(body)),before=await stat(object);
 assert.equal(await readlink(name),object);
 const deploy=async()=>{
  const context=new CheckContext(dir),site=new LocalSite(context);
  await site.start();
  await materialize({directory:dir,cache:site.cache,context:context.assets,offline:true});
  await verifyLocal({directory:dir,context:context.assets});
  await site.prepared();
  return {reason:site.assetReason,...context.assets.metrics};
 };
 const warm=await deploy();
 assert.equal(warm.reason,'hit');
 assert.equal(warm.hashes,0);
 assert.equal((await stat(object)).ino,before.ino);
 assert.equal((await pull()).hashBytes,0);
 await writeFile(join(cache,'assets.json'),'{');
 assert.equal((await deploy()).hashes,1);
 await writeFile(join(dir,'ops/asset-store.mjs'),'updated');
 assert.equal((await deploy()).reason,'inputs changed');
 await writeFile(object,'fake worktree');
 await utimes(object,before.atime,before.mtime);
 await assert.rejects(deploy(),/Asset operation failed/);
 await writeFile(object,body);
 assert.equal((await deploy()).hashes,1);
 await editPack({directory:dir,group:'cities/test'});
 await writeFile(name,'my edits');
 await assert.rejects(deploy(),/edited asset/);
 assert.equal(await readFile(name,'utf8'),'my edits');
}));

test('workspace cache rejects redirected storage and keeps receipts isolated',()=>fixture(async dir=>{
 const {pullAssets}=await import('../../ops/asset-store.mjs');
 const cache=join(dir,'.cache/local-deploy');
 await writeLock(dir,makeLock([record('data','body')]));
 await mkdir(join(dir,'foreign'));
 await symlink(join(dir,'foreign'),join(dir,'.cache'),'dir');
 await assert.rejects(pullAssets({directory:dir,cache,offline:true}),/directory link/);
 await assert.rejects(stat(join(dir,'foreign/local-deploy')),/ENOENT/);
}));

test('a worktree seeds offline from verified host bytes and never modifies the host cache',()=>fixture(async dir=>{
 const {execFileSync}=await import('node:child_process');
 const {readlink}=await import('node:fs/promises');
 const body='verified seed',lock=makeLock([record('data',body)]);
 const source=join(dir,'home/.cache/pilot-sim/assets/objects',digest(body));
 const target=join(dir,'.cache/local-deploy/objects',digest(body));
 const path=join(dir,'public/assets/cities/test/data');
 await mkdir(join(source,'..'),{recursive:true});
 await writeFile(join(dir,'.git'),'gitdir: /workbench-git');
 await writeLock(dir,lock);
 const code=`import {pullAssets} from ${JSON.stringify(new URL('../../ops/asset-store.mjs',import.meta.url).href)};
 console.log(JSON.stringify(await pullAssets({directory:process.cwd(),offline:true})))`;
 const pull=()=>JSON.parse(execFileSync(process.execPath,['--input-type=module','-e',code],{
  cwd:dir,encoding:'utf8',stdio:'pipe',env:{...process.env,HOME:join(dir,'home'),PILOT_ASSET_CACHE:''}
 }));
 await writeFile(source,'corrupt bytes');
 assert.throws(pull,/Missing offline asset/);
 await assert.rejects(stat(target),/ENOENT/);
 await writeFile(source,body);
 assert.equal(pull().seeded,1);
 assert.notEqual((await stat(source)).ino,(await stat(target)).ino);
 assert.equal(await readlink(path),target);
 await writeFile(target,'corrupt bytes');
 assert.equal(await readFile(source,'utf8'),body);
 assert.equal(pull().seeded,1);
 assert.equal(await readFile(path,'utf8'),body);
 assert.equal(pull().hashBytes,0);
}));

test('locked map copies seed offline before generators without overwriting edits',()=>fixture(async directory=>{
 const source=join(directory,'game/src/airports/data'),maps=join(directory,'public/assets/maps');
 await mkdir(source,{recursive:true});
 const files=[record('hongqiao-source.json','SHA'),record('pudong-source.json','PVG')];
 const lock=makeLock(files);
 lock.packs[0].prefix='assets/maps/';
 const pull=()=>materialize({directory,lock,cache:join(directory,'cache'),offline:true});
 await writeFile(join(source,'hongqiao.json'),'SHA');
 await writeFile(join(source,'pudong.json'),'BAD');
 await assert.rejects(pull(),e=>e.errors?.some(error=>error.message.includes('Missing offline asset: assets/maps/pudong-source.json')));
 await writeFile(join(source,'pudong.json'),'PVG');
 await mkdir(maps,{recursive:true});
 const target=join(maps,'pudong-source.json');
 await writeFile(target,'edit');
 await assert.rejects(pull(),/edited asset/);
 assert.equal(await readFile(target,'utf8'),'edit');
 await rm(target);
 assert.equal((await pull()).fetched,0);
 assert.equal(await readFile(target,'utf8'),'PVG');
 assert.equal(await readFile(join(maps,'hongqiao-source.json'),'utf8'),'SHA');
}));

test('split client synchronizes untracked media while compiler inputs and missing chunks invalidate Vite',()=>fixture(async root=>{
 const {LocalSite}=await import('../../ops/lib/local-site.mjs');
 const {CheckContext}=await import('../../ops/lib/check-context.mjs');
 const put=async(path,text)=>{
  await mkdir(join(root,path,'..'),{recursive:true});
  await writeFile(join(root,path),text);
 };
 await writeLock(root,makeLock([record('data','city')]));
 await put('public/assets/cities/test/data','city');
 await put('game/package-lock.json','{"packages":{}}');
 await put('game/index.html','<img src="/assets/icon.svg">');
 await put('game/aircraft-review.html','review');
 await put('game/src/main.js','main');
 const dep='game/node_modules/pkg/lib.js';
 await put(dep,'v1');
 let builds=0;
 const build=async()=>{
  const site=new LocalSite(new CheckContext(root));
  await site.start();
  await site.build({base:'/',splitPublic:true},async()=>{
   builds++;
   await put('game/dist/client/index.html','built');
   await put('game/dist/client/assets/main.js','chunk');
   await put('.cache/local-deploy/vite-inputs.json',JSON.stringify([dep]));
  },async()=>{
   await put('game/dist/server/index.js','worker');
   await put('game/dist/.openai/hosting.json','{}');
  });
  await site.finish();
 };
 await build();
 const source='public/assets/extra.svg',out='game/dist/client/assets/extra.svg';
 await put(source,'small');await build();
 assert.equal(await readFile(join(root,out),'utf8'),'small');
 await put(source,'newer');await build();
 assert.equal(await readFile(join(root,out),'utf8'),'newer');
 await put(out,'wrong');await build();
 assert.equal(await readFile(join(root,out),'utf8'),'newer');
 await rm(join(root,source));await build();
 await assert.rejects(stat(join(root,out)),/ENOENT/);
 assert.equal(builds,1);
 await put('public/assets/icon.svg','icon');await build();
 await put('public/assets/icon.svg','edit');await build();
 await rm(join(root,'public/assets/icon.svg'));await build();
 await put(dep,'v2');await build();
 await put('game/aircraft-review.html','changed');await build();
 await rm(join(root,'game/dist/client/assets/main.js'));await build();
 assert.equal(builds,7);
 // Once the offline inventory participates in the graph, even dynamically
 // requested media must invalidate the compiled manifest.
 const {viteFingerprint}=await import('../../ops/lib/vite-inputs.mjs');
 const plugin='game/scripts/offline-build.mjs';
 await put(plugin,'offline');
 const key=sha256=>viteFingerprint(new CheckContext(root),{base:'/'},[{path:'assets/extra.svg',sha256}],[dep,plugin]);
 assert.notEqual(await key('before'),await key('after'));
}));

test('previous frozen packs seed independent objects, reject bad digests and ignore links',()=>fixture(async dir=>{
 const {objectKey}=await import('../../ops/asset-store.mjs');
 const file=record('tile','prior tile'),lock=makeLock([file]),cache=join(dir,'.cache/local-deploy');
 const previousSite=join(dir,'old'),source=join(previousSite,'_flight-assets',objectKey(lock.packs[0],file));
 const target=join(cache,'objects',file.sha256);
 const pull=()=>materialize({directory:dir,lock,cache,offline:true,previousSite});
 await mkdir(join(source,'..'),{recursive:true});
 await writeFile(source,'wrong tile');
 await assert.rejects(pull(),/Asset operation failed/);
 assert.deepEqual(await readdir(join(cache,'objects')),[]);
 await rename(source,source+'.real');
 await writeFile(source+'.real','prior tile');
 await symlink(source+'.real',source);
 await assert.rejects(pull(),/Asset operation failed/);
 await rename(source+'.real',source);
 const result=await pull();
 assert.equal(result.previousHits,1);
 assert.equal(result.previousBytes,file.bytes);
 assert.notEqual((await stat(target)).ino,(await stat(source)).ino);
 await rm(previousSite,{recursive:true});
 assert.equal((await verifyLocal({directory:dir,lock})).files,1);
}));

test('fixed checks invalidate after data or code changes even when an earlier check uses narrower inputs',()=>fixture(async root=>{
 const {LocalSite}=await import('../../ops/lib/local-site.mjs');
 const {CheckContext}=await import('../../ops/lib/check-context.mjs');
 await writeLock(root,makeLock([record('data','city')]));
 for(const name of ['check-runway-radio','audit-runway-geometry'])await writeFile(join(root,'ops',name+'.mjs'),'export const v=1;');
 const run=async previous=>{
  const site=new LocalSite(new CheckContext(root),{});
  site.previous=previous;
  const calls=[];
  for(const task of [{script:'ops/check-jfk-city-data.mjs',dataInputs:['game/package.json']},
   {script:'ops/check-runway-radio.mjs'},{script:'ops/audit-runway-geometry.mjs'}]){
   await site.check({...task,outputs:[]},async()=>calls.push(task.script));
  }
  return {checks:site.checks,calls};
 };
 const cold=await run();
 assert.equal(cold.calls.length,3);
 assert.deepEqual((await run(cold)).calls,[]);
 await writeFile(join(root,'game/src/registry.js'),'changed');
 const changed=await run(cold);
 assert.equal(changed.calls.length,2);
 await writeFile(join(root,'public/assets/model.glb'),'new model');
 const media=await run(changed);
 assert.equal(media.calls.length,2);
 await mkdir(join(root,'game/node_modules/libtess'),{recursive:true});
 await writeFile(join(root,'game/node_modules/libtess/index.js'),'new tessellator');
 assert.equal((await run(media)).calls.length,2);
 await writeFile(join(root,'ops/check-runway-radio.mjs'),"import 'unknown-module';");
 const unresolved=await run(media);
 assert.deepEqual((await run(unresolved)).calls,['ops/check-runway-radio.mjs']);
}));

test('frozen verification requires the actual review page and works without the source worktree',()=>fixture(async dir=>{
 const {execFile}=await import('node:child_process');
 const {promisify}=await import('node:util');
 const {copyFile}=await import('node:fs/promises');
 const script=join(dir,'verify.mjs');
 await copyFile(new URL('../../.workbench/local-static-deploy.mjs',import.meta.url),script);
 await mkdir(join(dir,'site'));
 await writeFile(join(dir,'site/aircraft-review.html'),'expected');
 let response='expected';
 await withDownloadServer((request,res)=>{
  assert.equal(request.url,'/aircraft-review.html');
  res.end(response);
 },async url=>{
  const verify=()=>promisify(execFile)(process.execPath,[script,'verify'],{
   cwd:dir,env:{WORKBENCH_ARTIFACT_DIR:dir,WORKBENCH_DEPLOYMENT_MANIFEST:join(dir,'manifest.json'),WORKBENCH_DEPLOY_URL:url}
  });
  await verify();
  response='stale';
  await assert.rejects(verify(),/differs from the frozen build/);
 });
}));
