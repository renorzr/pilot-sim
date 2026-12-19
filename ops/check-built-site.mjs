import {createServer,request} from 'node:http';
import {readFile,stat,readdir} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import assert from 'node:assert/strict';
// An ephemeral loopback host validates each artifact at its actual mount prefix.
// It neither deploys nor touches the shared acceptance/preview service.
export async function checkBuiltSite({directory,base,records}){
 assert(/^\/(?:[^?#\\]*\/)?$/.test(base)&&!base.split('/').some(p=>p==='.'||p==='..'),'Build base must be a slash-terminated path');
 const root=resolve(directory,'client'),html=await readFile(resolve(root,'index.html'),'utf8');
 const urls=[...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(m=>m[1]).filter(url=>!/^https?:|^data:/.test(url));
 assert(urls.length>0,'No built entry assets');
 const server=createServer(async(req,res)=>{
  try{
   if(!req.url.startsWith(base)){res.writeHead(404).end();return;}
   const local=decodeURIComponent(req.url.slice(base.length).split('?')[0])||'index.html',file=resolve(root,local);
   if(!file.startsWith(root+sep)){res.writeHead(404).end();return;}
   if(req.method==='HEAD'){
    const info=await stat(file);
    if(!info.isFile())throw Error('Not a file');
    res.writeHead(200,{'Content-Length':info.size}).end();return;
   }
   const data=await readFile(file);res.setHeader('Content-Type',file.endsWith('.html')?'text/html':file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'application/octet-stream');res.end(data);
  }catch{res.writeHead(404).end();}
 });
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 try{
  const origin='http://127.0.0.1:'+server.address().port;
  const entry=await fetch(origin+base);
  assert.equal(entry.status,200);await entry.text();
  const checked=new Set(),pending=[...urls];
  const routes=new Set(records?.map(r=>r.path.slice('_flight-assets/'.length).match(/^packs\/.+?\/[a-f0-9]{64}\//)?.[0]));
  let localOrigin=false;
  for(const name of await readdir(root)){
   if(!name.endsWith('.html')||name==='index.html')continue;
   const page=await fetch(origin+base+name);assert.equal(page.status,200);
   const body=await page.text();
   for(const match of body.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)=["']([^"']+)["']/gi)){
    const asset=new URL(match[1],page.url);
    if(asset.origin===origin)pending.push(asset.pathname);
   }
  }
  async function bundleFiles(directory,prefix=''){
   for(const entry of await readdir(directory,{withFileTypes:true})){
    const path=prefix+entry.name;
    if(entry.isDirectory())await bundleFiles(resolve(directory,entry.name),path+'/');
    else if(/\.(js|css)$/.test(path))pending.push(base+'assets/'+path);
   }
  }
  await bundleFiles(resolve(root,'assets'));
  while(pending.length){
   const url=pending.pop();if(checked.has(url))continue;checked.add(url);
   assert(url.startsWith(base),'Wrong asset base: '+url);const response=await fetch(origin+url);assert.equal(response.status,200,url);
   const text=await response.text();assert(text.length>0,url);
   if(records&&url.endsWith('.js')){
    if(text.includes('/_flight-assets'))localOrigin=true;
    for(const match of text.matchAll(/packs\/[a-zA-Z0-9_/-]+?\/[a-f0-9]{64}\//g))routes.delete(match[0]);
   }
   if(url.endsWith('.css'))for(const match of text.matchAll(/url\(\s*["']?([^)"'\s]+)/gi)){
    if(match[1].startsWith('#'))continue;
    const asset=new URL(match[1],origin+url);
    if(asset.origin===origin)pending.push(asset.pathname);
   }
   if(/\.js$/.test(url))for(const match of text.matchAll(/\b(?:from\s*|import\s*(?:\(\s*)?)["']([^"']+)["']/g)){
    if(!match[1].startsWith('.')&&!match[1].startsWith('/'))continue;
    const dependency=new URL(match[1],origin+url);pending.push(dependency.pathname);
   }
  }
  if(records){
   assert(localOrigin&&!routes.size,'Missing local asset origin or locked pack routes in JS');
   // HEAD all locked URLs. Content is checked against SHA-256 before freezing.
   let next=0;
   async function probe(){
    while(next<records.length){
     const {path,bytes}=records[next++];
     const url=origin+base+path.split('/').map(encodeURIComponent).join('/');
     await new Promise((ok,fail)=>{
      request(url,{method:'HEAD'},response=>{
       response.resume();
       if(response.statusCode!==200||Number(response.headers['content-length'])!==bytes)fail(Error('Invalid versioned asset: '+path));
       else ok();
      }).on('error',fail).end();
     });
    }
   }
   const jobs=await Promise.allSettled(Array.from({length:4},probe));
   for(const job of jobs)if(job.status==='rejected')throw job.reason;
  }
  for(const path of ['server/index.js','.openai/hosting.json'])await stat(resolve(directory,path));
  console.log('Built hosting paths verified:',base,urls.length,'entry assets');
 }finally{await new Promise(ok=>server.close(ok));}
 return {base,entryAssets:urls.length};
}
