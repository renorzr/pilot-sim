#!/usr/bin/env node
// Publish only real, completed frozen-build captures, bound to their scenery
// identity. No screenshots are synthesised or modified by this authoring tool.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {previousEvidenceDirectory} from './qa/run.mjs';
import {execFileSync} from 'node:child_process';
import {HONGKONG,HONGKONG_2010,HONGKONG_LEGACY,HONGKONG_2010_LEGACY} from '../game/src/airports/registry.js';
import {HONGKONG_ARCHITECTURE_VERSION} from '../game/src/airports/hongkong-architecture.js';
const captures=await previousEvidenceDirectory(process.argv[2],'hongkong/v2-visual');
const root=new URL('../',import.meta.url),dest=new URL('public/assets/hongkong-review-v2/',root),report=JSON.parse(await readFile(join(captures,'report.json')));
assert(!report.failure&&report.errors?.length===0&&report.samples.length===32,'Complete real browser capture is required');
const airports={modern:HONGKONG,'2010':HONGKONG_2010,'modern-v1':HONGKONG_LEGACY,'2010-v1':HONGKONG_2010_LEGACY};
const shots={overview:'机场全景',terminal:'T1 屋顶与分叉客运廊',gate:'N24 与登机桥',satellite:'北卫星客运廊',lantau:'大屿山山脊',east:'东向进近与地形',west:'西向进近与岸线'};
const images=[];await mkdir(dest,{recursive:true});
for(const sample of report.samples){
 if(sample.edition.endsWith('v1')&&sample.shot!=='terminal')continue;
 const airport=airports[sample.edition];assert(airport);assert.equal(sample.manifestHash,airport.data.manifestHash,'Capture belongs to an old scenery revision');assert.equal(sample.semanticHash,airport.data.semanticHash);
 const file=`${sample.edition}-${sample.shot}${sample.mode==='lit'?'':'-'+sample.mode}.png`;assert.equal(sample.path,file);
 const bytes=await readFile(join(captures,file));assert(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])));
 await copyFile(join(captures,file),new URL(file,dest));images.push({file,label:shots[sample.shot],edition:sample.edition,shot:sample.shot,mode:sample.mode,layoutId:sample.layoutId,manifestHash:sample.manifestHash,semanticHash:sample.semanticHash,camera:sample.camera,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});
}
const manifest={version:1,capturedAt:new Date().toISOString(),sourceCommit:execFileSync('git',['rev-parse','HEAD'],{cwd:root}).toString().trim(),architectureGenerator:HONGKONG_ARCHITECTURE_VERSION,scenes:Object.values(airports).map(a=>({layoutId:a.data.layoutId,manifestHash:a.data.manifestHash,semanticHash:a.data.semanticHash})),images};
await writeFile(new URL('manifest.json',dest),JSON.stringify(manifest,null,2)+'\n');
const figure=image=>`<figure><a href="${image.file}" target="_blank" rel="noopener"><img src="${image.file}" alt="${image.edition} ${image.label}" loading="lazy"></a><figcaption>${image.edition==='modern'?'现代':image.edition==='2010'?'2010':'保留 '+image.edition} · ${image.label}${image.mode==='lit'?'':image.mode==='unlit'?' · 无阴影':' · 线框'} <a href="${image.file}" target="_blank" rel="noopener">查看原图</a></figcaption></figure>`;
const sections=Object.entries(shots).map(([shot,label])=>`<section><h2>${label}</h2><div class="pair">${images.filter(i=>i.shot===shot&&i.mode==='lit'&&!i.edition.endsWith('v1')).map(figure).join('')}</div></section>`).join('');
const diagnostics=images.filter(i=>i.mode!=='lit').map(figure).join(''),before=images.filter(i=>i.edition.endsWith('v1')).map(figure).join('');
await writeFile(new URL('index.html',dest),`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>香港机场 · 场景验收图集</title><style>body{margin:0 auto;padding:24px;max-width:1600px;background:#13242d;color:#e5eef0;font:16px/1.6 system-ui}a{color:#b8e2ed}.pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}figure{margin:0;background:#203640}img{display:block;width:100%;height:auto}figcaption{padding:10px}details{overflow-wrap:anywhere}section{margin:36px 0}@media(max-width:850px){.pair{grid-template-columns:1fr}}</style><body><nav><a href="../../hongkong-review.html">交互场景与固定视点</a> · <a href="../../">返回飞行</a></nav><h1>香港机场 · 现代与 2010 场景</h1><p>同一静态构建、同一地理相机视点的真实 WebGL 截图。点击图片查看原始 PNG。2010 没有现代北跑道、其填海、中场客运廊或 Sky Bridge。建筑屋顶、立面与桥段细部为注明来源的视觉估计。</p>${sections}<section><h2>山体诊断</h2><div class="pair">${diagnostics}</div></section><section><h2>返工前 v1 对照</h2><div class="pair">${before}</div></section><details><summary>来源、相机及资源身份</summary><p>机场事实与导航：香港民航处；影像：USGS Landsat；地形：USGS SRTM / Mapzen；现代岸线、建筑及历史自然山体交叉核验：© OpenStreetMap contributors / ODbL。<a href="https://hkie.org.hk/ea/en/project/9">T1 屋顶设计参考</a>；<a href="https://www.hongkongairport.com/en/media-centre/press-release/2010/pr_983">2010 年卫星客运廊和 SkyPier 启用记录</a>。未分发参考照片。</p><p><a href="manifest.json">图像校验值、场景版本与完整相机参数</a> · ${HONGKONG_ARCHITECTURE_VERSION}</p></details></body></html>\n`);
console.log(JSON.stringify({images:images.length,bytes:images.reduce((n,i)=>n+i.bytes,0),layouts:manifest.scenes.map(s=>s.layoutId)}));
