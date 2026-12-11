import {createServer} from 'node:http';
import {readFile,stat,readdir} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import assert from 'node:assert/strict';
// An ephemeral loopback host validates each artifact at its actual mount prefix.
// It neither deploys nor touches the shared acceptance/preview service.
export async function checkBuiltSite({directory,base}){
 assert(/^\/(?:[^?#\\]*\/)?$/.test(base)&&!base.split('/').some(p=>p==='.'||p==='..'),'Build base must be a slash-terminated path');
 const root=resolve(directory,'client'),html=await readFile(resolve(root,'index.html'),'utf8');
 const urls=[...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(m=>m[1]).filter(url=>!/^https?:|^data:/.test(url));
 assert(urls.length>0,'No built entry assets');
 const server=createServer(async(req,res)=>{
  try{
   if(!req.url.startsWith(base)){res.writeHead(404).end();return;}
   const local=decodeURIComponent(req.url.slice(base.length).split('?')[0])||'index.html',file=resolve(root,local);
   if(!file.startsWith(root+sep)){res.writeHead(404).end();return;}
   const data=await readFile(file);res.setHeader('Content-Type',file.endsWith('.html')?'text/html':file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'application/octet-stream');res.end(data);
  }catch{res.writeHead(404).end();}
 });
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 try{
  const origin='http://127.0.0.1:'+server.address().port;
  assert.equal((await fetch(origin+base)).status,200);
  const checked=new Set(),pending=[...urls];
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
   if(/\.js$/.test(url))for(const match of text.matchAll(/\b(?:from\s*|import\s*(?:\(\s*)?)["']([^"']+)["']/g)){
    if(!match[1].startsWith('.')&&!match[1].startsWith('/'))continue;
    const dependency=new URL(match[1],origin+url);pending.push(dependency.pathname);
   }
  }
  for(const path of ['server/index.js','.openai/hosting.json'])await stat(resolve(directory,path));
  console.log('Built hosting paths verified:',base,urls.length,'entry assets');
 }finally{await new Promise(ok=>server.close(ok));}
 return {base,entryAssets:urls.length};
}
