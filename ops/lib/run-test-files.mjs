import {run} from 'node:test';
import {readFile} from 'node:fs/promises';
import {saveProgress} from './impact.mjs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import reporter from './timing-reporter.mjs';
// A fixed, reviewable order avoids leaving the largest route matrix as a lone
// tail job. Only scheduling changes: Node still isolates EVERY file in its own
// process, including all Audio/document/contact-index globals.
export const heavyFiles=['world-airports','airline-aircraft','hongkong-flight','lga','regional-traffic','journey','continuous-flight','sichuan-balance','qf32','shuangliu','jfk-city','changi-city','lax-city'];
export function scheduleTestFiles(files){
 const priority=[...new Set(['world-airports','auto-cruise','airline-aircraft','lga','journey','hongkong-flight','shanghai',...heavyFiles])];
 const weight=file=>{const i=priority.findIndex(name=>file.endsWith('/'+name+'.test.mjs'));return i<0?priority.length:i;};
 return [...files].sort((a,b)=>weight(a)-weight(b)||a.localeCompare(b));
}
export async function runTestFiles(files,{concurrency=2}={}){
 if(process.env.NODE_TEST_CONTEXT)throw Error('The file scheduler must run outside a Node test worker');
 const ordered=scheduleTestFiles(files);
 const progress=process.env.PILOT_PROGRESS,match=process.env.PILOT_MATCH;
 delete process.env.PILOT_PROGRESS;delete process.env.PILOT_MATCH;
 const checkpoint=progress?JSON.parse(await readFile(progress,'utf8')):null;
 const events=run({files:ordered.map(file=>resolve(file)),concurrency,isolation:'process',
  ...(match?{testNamePatterns:[new RegExp(RegExp.escape(match))]}:{})});
 const completed=new Set(),matched=new Set();
 let failed=false;const seen=new Set();
 events.on('test:fail',event=>{failed=true;if(event.file)seen.add(resolve(event.file));});
 events.on('test:pass',event=>{if(event.file)seen.add(resolve(event.file));});
 async function* track(){
  for await(const event of events){
   const {type,data}=event;
   if(progress&&type==='test:complete'&&data.file){
    const file=ordered.find(f=>resolve(f)===resolve(data.file));
    if(file&&data.details.passed&&!data.skip&&!data.todo){
     if(resolve(data.name)!==resolve(data.file)){
      if(!match||data.name.includes(match))matched.add(file);
     }else if(matched.has(file)){
      completed.add(file);
      await saveProgress(progress,checkpoint.key,[...checkpoint.passed,...completed]);
      process.stdout.write('Passed '+file+'\n');
     }
    }
   }
   yield event;
  }
 }
 for await(const text of reporter(track()))process.stdout.write(text);
 if(match&&!matched.size){process.stderr.write('No passing test matched: '+match+'\n');failed=true;}
 const missing=ordered.filter(file=>!seen.has(resolve(file)));
 if(missing.length){process.stderr.write('Files produced no test results: '+missing.join(', ')+'\n');failed=true;}
 return !failed;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const [parallel,...files]=process.argv.slice(2);
 if(!files.length||!Number.isInteger(+parallel)||+parallel<1||+parallel>4)throw Error('Usage: run-test-files.mjs CONCURRENCY FILE...');
 if(!await runTestFiles(files,{concurrency:+parallel}))process.exitCode=1;
}
