#!/usr/bin/env node
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdtemp,copyFile,rename,rm,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {previousEvidenceDirectory,projectRoot} from './qa/run.mjs';
import {assets,current,identity,scenes,validateImages,checkGallery,expect,recovery} from './lib/hongkong-gallery.mjs';

const shots={n24:'N24 · 服务区与登机桥',fork:'T1 · 分叉屋面与幕墙转角',door18:'北卫星廊 · 18 号桥口',b7:'B7 · 滑行净空',overview:'机场全景',terminal:'T1 屋顶与分叉客运廊',gate:'N24 与登机桥',satellite:'北卫星客运廊',lantau:'大屿山山脊',east:'东向进近与地形',west:'西向进近与岸线'};

async function generate(runId){
 const captures=await previousEvidenceDirectory(runId,'hongkong/gallery');
 const run=JSON.parse(await readFile(join(captures,'../../run.json')));
 expect(runId+' status',run.status,'passed');
 const report=JSON.parse(await readFile(join(captures,'report.json')));
 expect(runId+' kind',report.kind,'gallery');
 assert(!report.failure&&report.errors?.length===0,'Incomplete browser run '+runId);
 await validateImages(captures,report.samples,{capture:true});
 const images=report.samples.map(({file,edition,shot,mode,layoutId,manifestHash,semanticHash,
  architectureGenerator,sceneFingerprint,camera,bytes,sha256})=>({
  file,label:shots[shot],edition,shot,mode,layoutId,manifestHash,semanticHash,
  architectureGenerator,sceneFingerprint,camera,bytes,sha256
 }));
 const manifest={version:2,runId,capturedAt:report.capturedAt,sourceCommit:run.commit,browser:report.browser,...identity,scenes,images};
 const temp=await mkdtemp(join(projectRoot,'qa/gallery-'));
 const stage=join(temp,'new'),backup=join(temp,'previous'),dest=join(assets,current);
 let saved=false;
 try{
  await mkdir(stage);
  for(const {file} of images)await copyFile(join(captures,file),join(stage,file));
  await writeFile(join(stage,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
  await writeIndex(stage,images);
  await checkGallery(stage);
  try{await rename(dest,backup);saved=true;}catch(e){if(e.code!=='ENOENT')throw e;}
  try{await rename(stage,dest);}catch(e){
   if(saved){await rename(backup,dest);saved=false;}
   throw e;
  }
  saved=false;
  console.log('Published',dest,identity.sceneFingerprint);
 }finally{
  if(!saved)await rm(temp,{recursive:true,force:true});
  else console.error('Recover previous gallery from',backup);
 }
}
function writeIndex(stage,images){
const revision=edition=>scenes.find(s=>s.edition===edition).layoutId.split('-').at(-1);
const figure=image=>`<figure><a href="${image.file}" target="_blank" rel="noopener"><img src="${image.file}" alt="${image.edition} ${image.label}" loading="lazy"></a><figcaption>${image.edition==='modern'?'现代':image.edition==='2010'?'2010':'保留 '+image.edition} · ${image.label}${image.mode==='lit'?'':image.mode==='unlit'?' · 无阴影':' · 线框'} <a href="${image.file}" target="_blank" rel="noopener">查看原图</a></figcaption></figure>`;
const sections=Object.entries(shots).map(([shot,label])=>`<section><h2>${label}</h2><div class="pair">${images.filter(i=>i.shot===shot&&i.mode==='lit'&&!i.edition.endsWith('v1')).map(figure).join('')}</div></section>`).join('');
const diagnostics=images.filter(i=>i.mode!=='lit').map(figure).join(''),before=images.filter(i=>i.edition.endsWith('v1')).map(figure).join('');
return writeFile(join(stage,'index.html'),`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>香港机场 · 场景验收图集</title><style>body{margin:0 auto;padding:24px;max-width:1600px;background:#13242d;color:#e5eef0;font:16px/1.6 system-ui}a{color:#b8e2ed}.pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}figure{margin:0;background:#203640}img{display:block;width:100%;height:auto}figcaption{padding:10px}details{overflow-wrap:anywhere}section{margin:36px 0}@media(max-width:850px){.pair{grid-template-columns:1fr}}</style><body><nav><a href="../../hongkong-review.html">交互场景与固定视点</a> · <a href="../../">返回飞行</a></nav><h1>香港机场 · 现代 ${revision('modern')} 与 2010 ${revision('2010')} 场景</h1><p><a href="../hongkong-apron-reference/index.html">机坪升级前后与浦东 108 对照</a> · 同一静态构建的真实 WebGL 截图。前四项为现代机坪专用视点，其余年代对照采用相同地理相机。点击图片查看原始 PNG。2010 没有现代北跑道、其填海、中场客运廊或 Sky Bridge。建筑屋顶、立面与桥段细部为注明来源的视觉估计。</p>${sections}<section><h2>山体诊断</h2><div class="pair">${diagnostics}</div></section><section><h2>返工前 v1 对照</h2><div class="pair">${before}</div></section><details><summary>来源、相机及资源身份</summary><p>机场事实与导航：香港民航处；影像：USGS Landsat；地形：USGS SRTM / Mapzen；现代岸线、建筑及历史自然山体交叉核验：© OpenStreetMap contributors / ODbL。<a href="https://hkie.org.hk/ea/en/project/9">T1 屋顶设计参考</a>；<a href="https://www.hongkongairport.com/en/media-centre/press-release/2010/pr_983">2010 年卫星客运廊和 SkyPier 启用记录</a>。未分发参考照片。</p><p><a href="manifest.json">图像校验值、场景版本与完整相机参数</a> · ${identity.architectureGenerator}</p></details></body></html>\n`);
}

try{await generate(process.argv[2]);}
catch(e){console.error(e.message+'\n'+recovery);process.exitCode=1;}
