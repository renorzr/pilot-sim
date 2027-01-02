import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm,copyFile} from 'node:fs/promises';
import {spawnSync,execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {digest,writeLock,packDigest} from '../asset-store.mjs';
import {target,delta,crc64} from '../asset-release.mjs';

test('multipart verification uses the OSS CRC-64 variant',()=>{
 assert.equal(crc64(Buffer.from('123456789')),0x995dc9bbdf1939fan.toString());
 assert.equal(crc64(Buffer.alloc(0)),'0');
});

const zero='0'.repeat(40);
test('only the exact main destination triggers release, including detached SHA pushes',()=>{
 const sha='a'.repeat(40),line=sha+' '+sha+' refs/heads/main '+zero;
 assert.deepEqual(target('x '+sha+' refs/tags/v1 '+zero+'\n'+line),{rev:sha,base:zero});
 assert.equal(target('(delete) '+zero+' refs/heads/main '+sha),undefined);
 assert.equal(target(line.replace('main','main-test')),undefined);
 const f={sha256:digest('data'),bytes:4,path:'assets/a.png'};
 assert.deepEqual(delta({media:[f,f],sources:[f]},{media:[f],sources:[]}),[['sources/v1/'+f.sha256+'.bin',f]]);
});

test('installed hook publishes fixed bytes, blocks errors, copies unchanged objects and reuses receipts',{timeout:45000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'pilot-hook-'));
 try{
  const root=join(dir,'.local/share/pilot-sim'),bin=join(dir,'bin'),remote=join(dir,'remote');
  for(const path of [bin,remote,join(dir,'game/src'),join(root,'objects'),join(root,'private')])await mkdir(path,{recursive:true});
  const env={...process.env,HOME:dir,PATH:bin+':'+process.env.PATH,FAKE:remote,GIT_CONFIG_GLOBAL:'/dev/null'};
  for(const key of ['GIT_DIR','GIT_WORK_TREE','GIT_INDEX_FILE','GIT_COMMON_DIR'])delete env[key];
  const git=(...args)=>execFileSync('git',args,{cwd:dir,env,encoding:'utf8'}).trim();
  git('init','-q');git('config','user.name','Example');git('config','user.email','test@example.invalid');
  const script=join(dir,'release.mjs');
  await copyFile(new URL('../asset-release.mjs',import.meta.url),script);
  execFileSync(process.execPath,[script,'install'],{cwd:dir,env});
  const preload=join(dir,'mock.mjs');
  await writeFile(preload,`
   import {readFile} from 'node:fs/promises';
   globalThis.fetch=async url=>{
    const key=new URL(url).pathname;
    if(!key.startsWith('/flight/verified/'))throw Error('Unexpected download '+key);
    try{return new Response(await readFile(process.env.FAKE+key));}
    catch{return new Response('',{status:404});}
   };
  `);
  env.NODE_OPTIONS='--import='+preload;
  await writeFile(join(bin,'ossutil'),`#!/usr/bin/env python3
import hashlib,sys,json,os,pathlib,shutil
args=sys.argv
get=lambda x:args[args.index(x)+1]
root=pathlib.Path(os.environ['FAKE'])
key=get('--key')
dest=root/key
dest.parent.mkdir(exist_ok=True,parents=True)
if args[2]=='put-object':
 assert get('--object-acl')==('private' if '/sources/' in key else 'public-read')
 assert '--forbid-overwrite' in args
 if dest.exists():
  print('FileAlreadyExists',file=sys.stderr)
  sys.exit(1)
 shutil.copyfile(get('--body')[7:],dest)
elif args[2]=='copy-object':
 shutil.copyfile(root/get('--copy-source').split('/',2)[2],dest)
else: assert args[2]=='head-object'
with open(root/'operations','a') as f:f.write(args[2]+' '+key+'\\n')
print(json.dumps({'Header':{'Etag':[hashlib.md5(dest.read_bytes()).hexdigest()]}} if args[2]=='head-object' else {}))
print('0.043(s) elapsed')
`,{mode:0o755});
  const record=(path,body)=>({path,sha256:digest(body),bytes:body.length});
  const image=record('assets/sample.png','photo'),source=record('authoring/a.wav','take');
  const sound=record('a.wav','clip'),files=[sound];
  const commit=async()=>{
   const lock={version:1,bucket:'oss://pilot-sim-assets/flight',origin:'https://pilot-sim-assets.oss-cn-hangzhou.aliyuncs.com/flight',
    packs:[{prefix:'assets/radio/',sha256:packDigest(files),files}]};
   await writeLock(dir,lock);
   await writeFile(join(dir,'ops/assets/media-lock.json'),JSON.stringify({version:1,files:[image]}));
   await writeFile(join(dir,'ops/assets/source-lock.json'),JSON.stringify({version:1,groups:[{sha256:source.sha256,bytes:4,files:[source]}]}));
   git('add','ops','game');git('commit','-qm','fixture');return git('rev-parse','HEAD');
  };
  const first=await commit();
  const run=(sha,base=zero)=>spawnSync(join(dir,'.git/hooks/pre-push'),['origin','https://github.com/renorzr/pilot-sim.git'],
   {env,cwd:dir,input:sha+' '+sha+' refs/heads/main '+base+'\n',encoding:'utf8',timeout:18000});
  await writeFile(join(root,'objects',sound.sha256),'clip');
  await writeFile(join(root,'private',source.sha256),'take');
  await writeFile(join(root,'objects',image.sha256),'wrong');
  assert.equal(run(first).status,1);
  await writeFile(join(root,'objects',image.sha256),'photo');
  await writeFile(join(dir,'ops/assets/media-lock.json'),'broken working tree');
  const ready=run(first);
  assert.equal(ready.status,0,ready.stderr);
  const log=()=>readFile(join(remote,'operations'),'utf8'),initial=await log();
  assert.equal(run(first).status,0);assert.equal(await log(),initial);
  files.push(record('b.wav','clip'));
  const next=await commit(),second=run(next,first);
  assert.equal(second.status,0,second.stderr);
  const diff=(await log()).slice(initial.length);
  assert.match(diff,/copy-object flight\/packs/);
  assert.doesNotMatch(diff,/put-object flight\/(media|sources|packs)/);
 }finally{await rm(dir,{recursive:true,force:true});}
});
