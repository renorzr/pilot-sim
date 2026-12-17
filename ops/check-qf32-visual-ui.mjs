// Run on the local review directory served by a Range-capable HTTP server.
// This only checks the delivered media. Flight fixtures live in qf32.test.mjs.
import assert from 'node:assert/strict';
import {connect} from './cdp.mjs';

const url=new URL(process.argv[2]??'http://127.0.0.1:18742/index.html');
const page=await fetch(url);
assert.equal(page.status,200);
assert.match(page.headers.get('content-type'),/text\/html/);
const range=await fetch(new URL('failure.webm',url),{headers:{Range:'bytes=512-1023'}});
assert.equal(range.status,206);
assert.match(range.headers.get('content-type'),/video\/webm/);
assert.match(range.headers.get('content-range'),/^bytes 512-1023\//);
assert.equal((await range.arrayBuffer()).byteLength,512);

const browser=await connect(url.href,1280,800);
try{
 await browser.waitFor('document.images.length===9 && [...document.images].every(i=>i.naturalWidth===960&&i.naturalHeight===540)');
 const originals=await browser.evaluate('[...document.images].map(i=>i.parentElement.href)');
 for(const path of originals){
  const res=await fetch(path);
  assert.equal(res.status,200);
  assert.match(res.headers.get('content-type'),/image\/jpeg/);
  assert((await res.arrayBuffer()).byteLength>10000);
 }
 const video='document.querySelector("video")';
 await browser.waitFor(video+'.readyState>=1');
 await browser.evaluate(video+'.play()');
 await browser.waitFor(video+'.currentTime>.1');
 await browser.click('[data-speed=".5"]');
 assert.equal(await browser.evaluate(video+'.playbackRate'),.5);
 await browser.evaluate(video+'.currentTime=1.3');
 await browser.waitFor(`!${video}.seeking && ${video}.currentTime>=1.3 && ${video}.readyState>=2`);
 assert.equal(await browser.evaluate(video+'.duration'),3);
 assert(!browser.events.some(e=>e.method==='Runtime.exceptionThrown'));
 console.log('9 original images, WebM playback, half speed, seek and HTTP 206 passed');
}finally{await browser.close();}
