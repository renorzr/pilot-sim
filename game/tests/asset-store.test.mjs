import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,stat,rm,symlink,rename} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createServer} from 'node:http';
import {digest,packDigest,validateLock,materialize,verifyLocal,downloadVerified,safePath,preparePublic,routesFor,writeLock,editPack} from '../../ops/asset-store.mjs';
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
test('downloads verify hashes and never publish corrupt or truncated bytes',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'pilot-oss-http-')),server=createServer((req,res)=>{res.end(req.url==='/good'?'complete':'bad');});await new Promise(ok=>server.listen(0,'127.0.0.1',ok));try{
 const url='http://127.0.0.1:'+server.address().port,target=join(dir,'data'),r=record('data','complete');await downloadVerified(url+'/good',target,r);assert.equal(await readFile(target,'utf8'),'complete');await assert.rejects(downloadVerified(url+'/bad',target,r),/checksum/);assert.equal(await readFile(target,'utf8'),'complete');
 }finally{await new Promise(ok=>server.close(ok));await rm(dir,{recursive:true,force:true});}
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
 for(const path of ['index.html','aircraft-review.html','assets/aircraft/skyline-a330-uv1.glb','assets/aircraft/skyline-a330-uv1-v2.glb','assets/aircraft/skyline-a330-342-uv1.glb','assets/aircraft/skyline-a330-342-uv1-v2.glb']){await mkdir(join(source,path,'..'),{recursive:true});await writeFile(join(source,path),'fixture');}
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

test('streamed downloads survive backpressure plus connection-close, follow redirects and clean interrupted bodies',async()=>{
 const {readdir}=await import('node:fs/promises');const dir=await mkdtemp(join(tmpdir(),'pilot-stream-')),body=Buffer.alloc(2*1024*1024,71),target=join(dir,'download'),item=record('download',body);
 const server=createServer((req,res)=>{
  assert.equal(req.headers['accept-encoding'],'identity');
  if(req.url==='/redirect'){res.writeHead(302,{Location:'/large'});res.end();return;}
  if(req.url==='/loop'){res.writeHead(302,{Location:'/loop'});res.end();return;}
  if(req.url==='/interrupted'){res.writeHead(200,{'Content-Length':body.length});res.write(body.subarray(0,1024));setImmediate(()=>res.destroy());return;}
  res.writeHead(200,{'Content-Length':body.length,Connection:'close'});res.end(body);
 });
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));const origin='http://127.0.0.1:'+server.address().port;
 try{
  await downloadVerified(origin+'/redirect',target,item);assert.deepEqual(await readFile(target),body);
  await assert.rejects(downloadVerified(origin+'/interrupted',target,item));assert.deepEqual(await readFile(target),body);
  await assert.rejects(downloadVerified(origin+'/loop',target,item),/redirects/);assert.deepEqual(await readdir(dir),['download']);
 }finally{await new Promise(ok=>server.close(ok));await rm(dir,{recursive:true,force:true});}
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
