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
