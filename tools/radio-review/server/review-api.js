import { validateReview } from '../web/review-model.js';
const json=(data,status=200,extra={})=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store',...extra}});
const readJSON=async object=>object?JSON.parse(await object.text()):null;
const keyFor=(dataset,id)=>`reviews/${dataset.version}/${id}.json`;
export function createWorker(assets,dataset){
 const items=new Map(dataset.items.map(item=>[item.id,item]));
 return {async fetch(request,env={}){
  const url=new URL(request.url),path=url.pathname;
  try{
   if(path.startsWith('/api/')){
    if(path==='/api/queue'&&request.method==='GET')return json(dataset);
    if(!env.REVIEW_STORAGE)return json({error:'服务器存储未就绪，草稿仍保留在当前浏览器。'},503);
    if(path==='/api/health'&&request.method==='GET')return json({ok:true,version:dataset.version,storage:'server'});
    if((path==='/api/reviews'||path==='/api/export')&&request.method==='GET'){
     const records=(await Promise.all(dataset.items.map(async item=>readJSON(await env.REVIEW_STORAGE.get(keyFor(dataset,item.id)))))).filter(Boolean);
     return json({schema:1,datasetVersion:dataset.version,catalogueFingerprint:dataset.catalogueFingerprint,exportedAt:new Date().toISOString(),records},200,path==='/api/export'?{'content-disposition':'attachment; filename="radio-reviews.json"'}:{});
    }
    const match=path.match(/^\/api\/reviews\/([a-f0-9]{20})$/),item=match&&items.get(match[1]);
    if(!item)return json({error:'找不到录音。'},404);
    const key=keyFor(dataset,item.id);
    if(request.method==='GET')return json({record:await readJSON(await env.REVIEW_STORAGE.get(key))});
    if(request.method!=='PUT')return json({error:'不支持的操作。'},405);
    if(request.headers.get('origin')&&request.headers.get('origin')!==url.origin)return json({error:'拒绝跨站保存。'},403);
    if(!request.headers.get('content-type')?.includes('application/json'))return json({error:'需要 JSON。'},415);
    const raw=await request.text();if(raw.length>100000)return json({error:'记录过大。'},413);
    let body;try{body=JSON.parse(raw);}catch{return json({error:'记录格式有误。'},400);}
    const checked=validateReview(body,item,dataset.version);
    if(checked.errors.length)return json({error:checked.errors.join('；'),issues:checked.errors},422);
    const previous=await env.REVIEW_STORAGE.get(key),current=await readJSON(previous);
    if(body.baseRevision!==(current?.revision??0))return json({error:'服务器上有更新，已保留本机草稿。',current},409);
    const record={...checked.value,revision:(current?.revision??0)+1,updatedAt:new Date().toISOString()};
    const result=await env.REVIEW_STORAGE.put(key,JSON.stringify(record),{httpMetadata:{contentType:'application/json'},onlyIf:new Headers(previous?{'If-Match':previous.httpEtag}:{'If-None-Match':'*'})});
    if(!result)return json({error:'另一个窗口刚刚保存了更新，已保留本机草稿。',current:await readJSON(await env.REVIEW_STORAGE.get(key))},409);
    return json({record});
   }
   if(!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405});
   const asset=assets[path==='/'?'/index.html':path];if(!asset)return new Response('Not found',{status:404});
   const bytes=Uint8Array.from(atob(asset.body),c=>c.charCodeAt(0));
   const headers={'content-type':asset.type,'x-content-type-options':'nosniff','referrer-policy':'same-origin','cache-control':path.startsWith('/audio/')?'private, max-age=31536000, immutable':'no-cache','accept-ranges':'bytes'};
   if(path.startsWith('/audio/')&&request.headers.has('range')){
    const range=request.headers.get('range').match(/^bytes=(\d*)-(\d*)$/);
    if(!range||(!range[1]&&!range[2]))return new Response(null,{status:416,headers:{'content-range':`bytes */${bytes.length}`}});
    const start=range[1]?Number(range[1]):Math.max(0,bytes.length-Number(range[2]));
    const end=range[1]?(range[2]?Math.min(bytes.length-1,Number(range[2])):bytes.length-1):bytes.length-1;
    if(start>end||start>=bytes.length)return new Response(null,{status:416,headers:{'content-range':`bytes */${bytes.length}`}});
    return new Response(request.method==='HEAD'?null:bytes.slice(start,end+1),{status:206,headers:{...headers,'content-length':String(end-start+1),'content-range':`bytes ${start}-${end}/${bytes.length}`}});
   }
   return new Response(request.method==='HEAD'?null:bytes,{headers:{...headers,'content-length':String(bytes.length)}});
  }catch(error){console.error('Review request failed',error?.message);return json({error:'服务器暂时无法处理，请重试。草稿保留在当前浏览器。'},500);}
 }};
}
