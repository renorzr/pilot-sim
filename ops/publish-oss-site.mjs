// Upload a tested static build. Verify assets before replacing the entry page.
// Uses ossutil's existing credential configuration; never receives secret args.
import {fetchOSS} from './lib/oss-fetch.mjs';
import {readFile,writeFile,mkdir,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {planUploads,manifestKey} from './lib/oss-incremental.mjs';
import {resolve,extname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {project,runOss,checkPublished} from './asset-store.mjs';
import {deployBatch} from './lib/deploy-progress.mjs';
import {verifyPublishedAssets} from './verify-game-assets.mjs';
import {batchOutput, evidenceDirectory} from './qa/run.mjs';

const mime={'.js':'text/javascript','.css':'text/css','.wasm':'application/wasm','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.mp3':'audio/mpeg','.mp4':'video/mp4','.woff2':'font/woff2','.html':'text/html; charset=utf-8'};
// Vite lists bundle outputs, excluding files copied verbatim from publicDir.
async function immutableAssets(directory){
 const manifest=JSON.parse(await readFile(resolve(directory,'vite-manifest.json'),'utf8'));
 const files=new Set();
 for(const {file,css=[],assets=[]} of Object.values(manifest)){
  for(const output of [file,...css,...assets]){
   if(/^assets\/[^/]+-[\w-]{8}\.[^/.]+$/.test(output))files.add(output.slice('assets/'.length));
  }
 }
 return files;
}

export async function publishOSS({directory=resolve(project,'game/dist/client'),bucket='oss://pilot-sim-assets',origin='https://yunji.renorzr.top',report,assetLock}={}){
 if(!/^oss:\/\/[a-z0-9-]+$/.test(bucket))throw Error('Expected a bucket root');
 if(new URL(origin).protocol!=='https:')throw Error('Release verification requires HTTPS');
 origin=origin.replace(/\/$/,'');
 const html=await readFile(resolve(directory,'index.html'));
 const sourceCommit=process.env.GITHUB_SHA||null;
 if(sourceCommit&&!/^[a-f0-9]{40}$/.test(sourceCommit))throw Error('Invalid source commit');
 if(!html.includes(Buffer.from('src="/assets/')))throw Error('Build with VITE_BASE_PATH=/ for the OSS root site');
 const immutable=await immutableAssets(directory);
 const upload=args=>runOss(args,{timeout:180000});
 console.log('[OSS] Checking asset pack receipts');
 const {verifiedPacks}=await checkPublished({lock:assetLock});
 console.log('[OSS] Verified packs',verifiedPacks);
 const plan=await planUploads(directory,origin);
 await deployBatch('upload',plan.changed,async path=>{
  const local=resolve(directory,'assets',path),hashed=immutable.has(path);
  // Retry individual parts on slow runner connections, keeping the per-file deadline.
  await upload(['cp',local,bucket+'/assets/'+path,
   '--bigfile-threshold','1M','--part-size','512K','--parallel','4','--retry-times','3',
   '--acl','public-read','--cache-control',hashed?'public,max-age=31536000,immutable':'public,max-age=300','--content-type',mime[extname(path)]||'application/octet-stream','--no-progress',...(hashed?['--ignore-existing']:['--force'])]);
 },6);
 const verified=await verifyPublishedAssets({directory,origin,paths:plan.changed});
 const manifest=plan.finish(verified.results);
 const sha=createHash('sha256').update(html).digest('hex');
 console.log('[OSS] Saving entry snapshot',sha);
 // Keep an immutable entry snapshot for rollback. Never delete earlier assets.
 await upload(['cp',resolve(directory,'index.html'),bucket+'/flight/site-releases/'+sha+'/index.html','--acl','public-read','--cache-control','public,max-age=31536000,immutable','--content-type',mime['.html'],'--ignore-existing','--no-progress']);
 await upload(['cp',resolve(directory,'sw.js'),bucket+'/sw.js','--acl','public-read','--cache-control','no-cache','--content-type',mime['.js'],'--no-progress','--force']);
 console.log('[OSS] Publishing index.html',sourceCommit);
 await upload(['cp',resolve(directory,'index.html'),bucket+'/index.html','--acl','public-read','--cache-control','no-cache','--content-type',mime['.html'],'--no-progress','--force',...(sourceCommit?['--metadata','source-commit='+sourceCommit]:[])]);
 const published=await verifyPublishedAssets({directory,origin,entry:true,paths:[]});
 if(sourceCommit){const response=await fetchOSS(origin+'/index.html',{cache:'no-cache',signal:AbortSignal.timeout(30000)});if(!response.ok||response.headers.get('x-oss-meta-source-commit')!==sourceCommit)throw Error('Published entry does not identify this source commit');}
 if(manifest){
  const temp=await mkdtemp(resolve(tmpdir(),'oss-manifest-'));
  try{
   const file=resolve(temp,'assets.json');
   await writeFile(file,manifest);
   await upload(['cp',file,bucket+'/'+manifestKey,'--acl','public-read','--cache-control','no-cache','--content-type','application/json','--no-progress','--force']);
  }finally{await rm(temp,{recursive:true,force:true});}
 }
 const result={time:new Date().toISOString(),sourceCommit,bucket,origin,files:plan.paths.length,uploaded:verified.files,skipped:plan.paths.length-verified.files,notModified:plan.confirmed,htmlSHA256:published.htmlSHA256,entrySnapshot:bucket+'/flight/site-releases/'+sha+'/index.html',previousAssetsRetained:true};
 if(report){await mkdir(resolve(report,'..'),{recursive:true});await writeFile(report,JSON.stringify(result,null,2)+'\n');}
 return result;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const args=process.argv.slice(2),options={};
 for(let i=0;i<args.length;i+=2){const key={'--origin':'origin','--bucket':'bucket','--directory':'directory','--report':'report'}[args[i]];if(!key||!args[i+1])throw Error('Unknown/missing release option');options[key]=args[i+1];}
 await evidenceDirectory('publish-oss-site');
 options.report=await batchOutput(project,options.report||'release.json');
 console.log(JSON.stringify(await publishOSS(options),null,2));
}
