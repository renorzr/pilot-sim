import test from 'node:test';
import assert from 'node:assert/strict';
import {copyFile,readdir,stat,mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {createServer} from 'node:https';
import {getCACertificates,setDefaultCACertificates} from 'node:tls';
import {publishOSS} from '../publish-oss-site.mjs';
import {project,hashFile,digest,packDigest,packProof,runOss} from '../asset-store.mjs';

async function fixture(run){
 const dir=await mkdtemp(join(tmpdir(),'pilot-oss-release-')),client=join(dir,'client'),store=join(dir,'store'),bin=join(dir,'bin');
 const originalCA=getCACertificates(),originalPath=process.env.PATH,originalCommit=process.env.GITHUB_SHA,originalRoot=process.env.TEST_OSS_ROOT;
 let server;
 try{
  await Promise.all([mkdir(join(client,'assets'),{recursive:true}),mkdir(join(store,'assets'),{recursive:true}),mkdir(bin)]);
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',join(dir,'key.pem'),'-out',join(dir,'cert.pem'),'-days','1','-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1'],{stdio:'ignore'});
  const cert=await readFile(join(dir,'cert.pem'),'utf8');setDefaultCACertificates([...originalCA,cert]);
  const html='<script type="module" src="/assets/index-AbCd1234.js"></script>';
  await Promise.all([writeFile(join(client,'index.html'),html),writeFile(join(client,'assets/index-AbCd1234.js'),'window.loaded=true;'),writeFile(join(client,'assets/sky.jpg'),'new image'),writeFile(join(store,'index.html'),'previous entry'),writeFile(join(store,'assets/sky.jpg'),'previous image')]);
  await writeFile(join(client,'vite-manifest.json'),JSON.stringify({'index.html':{file:'assets/index-AbCd1234.js',isEntry:true}}));
  // Model ossutil's default confirmation: with ignored stdin an existing object
  // is skipped successfully unless --force is explicitly supplied.
  await writeFile(join(bin,'ossutil'),`#!/usr/bin/env python3
import sys,os,pathlib,shutil,json
a=sys.argv[1:]
if a[1]=='blocked':
 import time
 time.sleep(10)
assert a[0]=='cp' and a[2].startswith('oss://test-assets/')
root=pathlib.Path(os.environ['TEST_OSS_ROOT'])
path=root/a[2].removeprefix('oss://test-assets/')
with (root/'operations.jsonl').open('a') as f:f.write(json.dumps(a)+'\\n')
if path.exists() and ('--ignore-existing' in a or '--force' not in a):sys.exit(0)
path.parent.mkdir(parents=True,exist_ok=True)
shutil.copyfile(a[1],path)
if '--metadata' in a:
 key,value=a[a.index('--metadata')+1].split('=',1)
 pathlib.Path(str(path)+'.meta.json').write_text(json.dumps({key:value}))
`,{mode:0o755});
  process.env.PATH=bin+':'+originalPath;process.env.TEST_OSS_ROOT=store;process.env.GITHUB_SHA='1'.repeat(40);
  const files=[{path:'data.json',bytes:4,sha256:digest('data')}],pack={prefix:'assets/cities/test/',sha256:packDigest(files),files};
  const state={corrupt:false};
  server=createServer({cert,key:await readFile(join(dir,'key.pem'))},async(req,res)=>{
   try{
    if(req.url.startsWith('/verified/')){res.setHeader('content-type','application/json');res.end(JSON.stringify(packProof(pack)));return;}
    const name=req.url==='/'?'index.html':req.url.slice(1),path=join(store,name);
    const meta=await readFile(path+'.meta.json','utf8').then(JSON.parse).catch(()=>({}));
    if(meta['source-commit'])res.setHeader('x-oss-meta-source-commit',meta['source-commit']);
    if(state.unavailable && name==='assets/sky.jpg'){res.statusCode=503;res.end();return;}
    const body=state.corrupt&&name.endsWith('.js')?'corrupt transport':await readFile(path);
    const etag='"'+digest(body)+'"';
    if(req.headers['accept-encoding']==='identity')res.setHeader('etag',etag);
    if(req.headers['if-none-match']===etag){res.statusCode=304;res.end();return;}
    res.end(body);
   }catch{res.statusCode=404;res.end('missing');}
  });
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  const origin='https://127.0.0.1:'+server.address().port,assetLock={version:1,origin,bucket:'oss://test-assets',packs:[pack]};
  await run({directory:client,store,html,state,options:{directory:client,bucket:'oss://test-assets',origin,report:join(dir,'release.json'),assetLock}});
 }finally{
  if(server){server.closeAllConnections();await new Promise(ok=>server.close(ok));}
  setDefaultCACertificates(originalCA);process.env.PATH=originalPath;
  for(const [key,value]of [['GITHUB_SHA',originalCommit],['TEST_OSS_ROOT',originalRoot]])if(value===undefined)delete process.env[key];else process.env[key]=value;
  await rm(dir,{recursive:true,force:true});
 }
}

test('unattended publishing replaces an existing entry/image and verifies commit metadata',()=>fixture(async({store,html,options})=>{
 const release=await publishOSS(options);
 assert.equal(await readFile(join(store,'index.html'),'utf8'),html);
 assert.equal(await readFile(join(store,'assets/sky.jpg'),'utf8'),'new image');
 assert.equal(release.sourceCommit,'1'.repeat(40));assert.equal(release.files,2);
 assert.equal(release.htmlSHA256,digest(html));
 const operations=(await readFile(join(store,'operations.jsonl'),'utf8')).trim().split('\n').map(JSON.parse);
 const asset=operations.find(a=>a[2].endsWith('/index-AbCd1234.js'));
 assert.equal(asset[asset.indexOf('--bigfile-threshold')+1],'1M');
 assert.equal(asset[asset.indexOf('--part-size')+1],'512K');
 assert(asset.includes('--ignore-existing'));
 const entry=operations.findIndex(a=>a[2]==='oss://test-assets/index.html');
 assert(entry>operations.findIndex(a=>a[2].includes('/site-releases/')));
 assert(operations[entry].includes('--force'));
}));

test('only Vite outputs get immutable caching, even when public names resemble hashes',()=>fixture(async({directory,store,options})=>{
 // Generate a tiny real bundle with the same manifest option as build-oss.
 const root=join(directory,'..','source');
 await mkdir(root);
 await writeFile(join(root,'index.html'),'<script type="module" src="/main.js"></script>');
 await writeFile(join(root,'main.js'),"import './main.css';import url from './engine.wasm?url';console.log(url)");
 await writeFile(join(root,'main.css'),'body{color:blue}');
 await writeFile(join(root,'engine.wasm'),new Uint8Array(5000));
 const fixed=['aircraft/liveries/a320-uv1-template.svg'];
 for(const folder of ['hongkong-review-current','hongkong-review-v2']){
  for(const era of ['2010','modern'])for(const view of ['terminal','v1-terminal','overview'])fixed.push(folder+'/'+era+'-'+view+'.png');
 }
 for(const when of ['before','after'])for(const view of ['homes300','shanghai','xiaoshan'])fixed.push('shanghai-night-review/'+when+'-'+view+'.jpg');
 for(const airport of ['hongqiao','pudong'])fixed.push('shanghai-night-review/'+airport+'-taxi-day.jpg');
 for(const path of fixed){
  const local=join(root,'public/assets',path),remote=join(store,'assets',path);
  await mkdir(dirname(local),{recursive:true});
  await mkdir(dirname(remote),{recursive:true});
  await copyFile(join(project,'public/assets',path),local);
  await writeFile(remote,'old bytes');
 }
 // Root-level files can match Vite's naming pattern too.
 await writeFile(join(root,'public/assets/helper-AbCd1234.js'),'new helper');
 await writeFile(join(store,'assets/helper-AbCd1234.js'),'old helper');
 fixed.push('helper-AbCd1234.js');
 execFileSync(process.execPath,[join(project,'game/node_modules/vite/bin/vite.js'),'build','--manifest','vite-manifest.json','--outDir',directory,'--emptyOutDir'],{cwd:root,stdio:'inherit'});
 const outputs=(await readdir(join(directory,'assets'),{withFileTypes:true}))
  .filter(item=>item.isFile()&&!fixed.includes(item.name)).map(item=>'assets/'+item.name);
 for(const ext of ['js','css','wasm'])assert(outputs.some(file=>file.endsWith('.'+ext)),ext);
 await publishOSS(options);
 const operations=(await readFile(join(store,'operations.jsonl'),'utf8')).trim().split('\n').map(JSON.parse);
 const check=(file,immutable)=>{
  const args=operations.find(a=>a[2]==='oss://test-assets/'+file);
  assert(args,file);
  assert.equal(args.includes('--force'),!immutable,file);
  assert.equal(args.includes('--ignore-existing'),immutable,file);
  assert.equal(args[args.indexOf('--cache-control')+1],immutable?'public,max-age=31536000,immutable':'public,max-age=300',file);
 };
 for(const file of outputs)check(file,true);
 for(const path of fixed){
  check('assets/'+path,false);
  const local=join(directory,'assets',path),remote=join(store,'assets',path);
  assert.equal((await stat(remote)).size,(await stat(local)).size,path);
  assert.equal(await hashFile(remote),await hashFile(local),path);
 }
 assert(!operations.some(a=>a[2].endsWith('/vite-manifest.json')));
}));

test('a missing build manifest stops publication before uploading',()=>fixture(async({directory,store,options})=>{
 await rm(join(directory,'vite-manifest.json'));
 await assert.rejects(publishOSS(options),/ENOENT.*vite-manifest/);
 await assert.rejects(readFile(join(store,'operations.jsonl')),{code:'ENOENT'});
}));

test('a corrupt public asset fails verification before the existing entry can change',()=>fixture(async({store,state,options})=>{
 state.corrupt=true;
 await assert.rejects(publishOSS(options),error=>error instanceof AggregateError&&error.errors.some(e=>/Public asset hash mismatch/.test(e.message)));
 assert.equal(await readFile(join(store,'index.html'),'utf8'),'previous entry');
 const operations=(await readFile(join(store,'operations.jsonl'),'utf8')).trim().split('\n').map(JSON.parse);
 assert(!operations.some(a=>a[2]==='oss://test-assets/index.html'));
}));

test('a stalled OSS copy is terminated and reports its destination',()=>fixture(async()=>{
 await assert.rejects(runOss(['cp','blocked','oss://test-assets/slow.js'],{timeout:250}),
  /timed out after 250ms: oss:\/\/test-assets\/slow\.js/);
}));

test('bootstrap, repeat, edit and remote drift only upload differing files',()=>fixture(async({directory,store,options})=>{
 const local=join(directory,'assets/sky.jpg'),remote=join(store,'assets/sky.jpg');
 await writeFile(remote,await readFile(local));
 const uploads=async()=> (await readFile(join(store,'operations.jsonl'),'utf8')).trim().split('\n')
  .map(line=>JSON.parse(line)[2]).filter(key=>key.startsWith('oss://test-assets/assets/'));
 const first=await publishOSS(options);
 assert.equal(first.uploaded,1);
 assert.equal(first.skipped,1);
 assert.deepEqual(await uploads(),['oss://test-assets/assets/index-AbCd1234.js']);
 process.env.GITHUB_SHA='2'.repeat(40);
 const repeat=await publishOSS(options);
 assert.equal(repeat.notModified,2);
 assert.equal(repeat.uploaded,0);
 assert.equal((await uploads()).length,1);
 await writeFile(local,'new photo');
 const edit=await publishOSS(options);
 assert.equal(edit.uploaded,1);
 assert.equal(edit.notModified,1);
 assert.equal(await readFile(remote,'utf8'),'new photo');
 await writeFile(remote,'bad photo');
 assert.equal((await publishOSS(options)).uploaded,1);
 assert.equal(await readFile(remote,'utf8'),'new photo');
 await rm(join(store,'assets/index-AbCd1234.js'));
 assert.equal((await publishOSS(options)).uploaded,1);
 assert.equal((await uploads()).length,4);
}));

test('transient public errors do not trigger overwrites',()=>fixture(async({state,store,options})=>{
 state.unavailable=true;
 await assert.rejects(publishOSS(options),error=>error.errors.some(e=>/HTTP 503/.test(e.message)));
 assert.equal(await readFile(join(store,'index.html'),'utf8'),'previous entry');
 await assert.rejects(readFile(join(store,'operations.jsonl')),{code:'ENOENT'});
}));
