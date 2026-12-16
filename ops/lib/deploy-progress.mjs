import {concurrent} from '../asset-store.mjs';

const elapsed = start => ((performance.now()-start)/1000).toFixed(1)+'s';

export async function deployBatch(phase, paths, work, workers) {
 const active = new Map(), start = performance.now();
 let done = 0;
 function progress() {
  const pending = Array.from(active, ([path,time]) => path+' ('+elapsed(time)+')');
  console.log('[OSS]', phase, done+'/'+paths.length, elapsed(start), ...pending);
 }
 progress();
 const timer = setInterval(progress, 30000);
 try {
  await concurrent(paths, async path => {
   const time = performance.now();
   active.set(path,time);
   try {
    await work(path);
    done++;
    if (performance.now()-time >= 10000) console.log('[OSS]', phase, 'slow', path, elapsed(time));
   } catch (error) {
    console.error('[OSS]', phase, 'failed', path, elapsed(time), error.message);
    throw error;
   } finally {
    active.delete(path);
   }
  }, workers);
 } finally {
  clearInterval(timer);
  progress();
 }
}
