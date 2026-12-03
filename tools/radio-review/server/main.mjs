import http from 'node:http';
import {readFile,mkdir,writeFile,rename} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {timingSafeEqual} from 'node:crypto';
import {createWorker} from './review-api.js';
import {ReviewStorage} from './sqlite-storage.mjs';
export const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
export const dataset=JSON.parse(await readFile(resolve(root,'data/queue.json'),'utf8'));
export const retakesDataset=await readFile(resolve(root,'data/retakes.json'),'utf8').then(JSON.parse).catch(error=>{if(error.code==='ENOENT')return null;throw error;});
export const allDatasets=[dataset,...(retakesDataset?[retakesDataset]:[])];
export async function assetsFor(data=dataset){
 const assets={};
 for(const file of ['index.html','style.css','app.js','review-model.js'])assets['/'+file]={type:{html:'text/html; charset=utf-8',css:'text/css; charset=utf-8',js:'text/javascript; charset=utf-8'}[file.split('.').at(-1)],body:(await readFile(resolve(root,'web',file))).toString('base64')};
 for(const item of data.items)assets[item.audio]={type:'audio/flac',body:(await readFile(resolve(root,'.'+item.audio))).toString('base64')};
 return assets;
}
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
export async function createServer({storage,token,origin='https://flight.awsdev.renorzr.top',prefix='/radio-review/',cookieSecure=true}={}){
 if(!token||token.length<32)throw new Error('A private review access key is required');
 const workers=new Map(await Promise.all(allDatasets.map(async data=>[data.round==='retakes'?'retakes':'primary',createWorker(await assetsFor(data),data)]))),cookieName='pilot_radio_review';
 return http.createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,origin);
   const headers={'x-content-type-options':'nosniff','referrer-policy':'no-referrer','x-robots-tag':'noindex, nofollow, noarchive','cache-control':'no-store'};
   if(url.searchParams.has('key')){
    if(req.method!=='GET'||!['/','/retakes/'].includes(url.pathname)||!same(url.searchParams.get('key'),token)){res.writeHead(403,headers);res.end('无效的听审链接');return;}
    res.writeHead(303,{...headers,location:prefix+(url.pathname==='/retakes/'?'retakes/':''),'set-cookie':`${cookieName}=${token}; Path=${prefix}; HttpOnly; SameSite=Strict; Max-Age=31536000${cookieSecure?'; Secure':''}`});res.end();return;
   }
   const cookies=new Map((req.headers.cookie||'').split(';').map(part=>part.trim().split('='))),bearer=req.headers.authorization?.replace(/^Bearer /,'');
   if(!same(cookies.get(cookieName),token)&&!same(bearer,token)){
    res.writeHead(403,{...headers,'content-type':'text/html; charset=utf-8'});res.end('<!doctype html><meta charset="utf-8"><title>通话听审台</title><p>请通过专用听审链接进入。</p>');return;
   }
   if(!['GET','HEAD','PUT'].includes(req.method)){res.writeHead(405,headers);res.end();return;}
   if(req.method==='PUT'&&req.headers.origin&&req.headers.origin!==origin){res.writeHead(403,headers);res.end('跨站请求已拒绝');return;}
   if(url.pathname==='/retakes'){res.writeHead(308,{...headers,location:prefix+'retakes/'});res.end();return;}
   const round=url.pathname.startsWith('/retakes/')?'retakes':'primary',worker=workers.get(round);
   if(!worker){res.writeHead(404,headers);res.end('补录录音尚未准备好');return;}
   if(round==='retakes')url.pathname=url.pathname.slice('/retakes'.length);
   const chunks=[];let length=0;
   for await(const chunk of req){length+=chunk.length;if(length>100000){res.writeHead(413,headers);res.end('记录过大');return;}chunks.push(chunk);}
   const body=Buffer.concat(chunks),request=new Request(url,{method:req.method,headers:req.headers,...(body.length?{body}:{})});
   const response=await worker.fetch(request,{REVIEW_STORAGE:storage});
   res.writeHead(response.status,{...Object.fromEntries(response.headers),...headers});res.end(Buffer.from(await response.arrayBuffer()));
  }catch(error){console.error('Review server error:',error.message);if(!res.headersSent)res.writeHead(500,{'content-type':'application/json; charset=utf-8'});res.end(JSON.stringify({error:'本机服务器暂时无法保存，草稿仍保留在浏览器。'}));}
 });
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 process.umask(0o077);
 const dataDir=resolve(process.env.REVIEW_DATA_DIR||'/home/ubuntu/.local/share/pilot-sim/radio-review');await mkdir(dataDir,{recursive:true,mode:0o700});
 const token=(await readFile(resolve(dataDir,'access.key'),'utf8')).trim(),storage=new ReviewStorage(resolve(dataDir,'reviews.sqlite'));
 const server=await createServer({storage,token,origin:process.env.REVIEW_ORIGIN||'https://flight.awsdev.renorzr.top'});
 // Stable on-disk export lets later production work proceed without any hosted service.
 const snapshot=async()=>{const rounds=await Promise.all(allDatasets.map(async data=>{const records=(await Promise.all(data.items.map(async item=>{const r=await storage.get(`reviews/${data.version}/${item.id}.json`);return r?JSON.parse(await r.text()):null;}))).filter(Boolean);return{schema:1,datasetVersion:data.version,catalogueFingerprint:data.catalogueFingerprint,records};}));const snapshotPath=resolve(dataDir,'latest-export.json');await writeFile(snapshotPath+'.tmp',JSON.stringify({...rounds[0],exportedAt:new Date().toISOString(),rounds:rounds.slice(1)},null,2),{mode:0o600});await rename(snapshotPath+'.tmp',snapshotPath);};
 await snapshot();const timer=setInterval(()=>snapshot().catch(e=>console.error('Snapshot failed',e.message)),30000);timer.unref();
 server.listen(Number(process.env.REVIEW_PORT||18085),'127.0.0.1',()=>console.log('Local radio review service ready'));
 for(const event of ['SIGINT','SIGTERM'])process.on(event,()=>server.close(async()=>{clearInterval(timer);await snapshot();storage.close();process.exit(0);}));
}
