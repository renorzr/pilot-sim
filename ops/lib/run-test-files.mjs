import {run} from 'node:test';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import reporter from './timing-reporter.mjs';
// A fixed, reviewable order avoids leaving the largest route matrix as a lone
// tail job. Only scheduling changes: Node still isolates EVERY file in its own
// process, including all Audio/document/contact-index globals.
export const heavyFiles=['world-airports','airline-aircraft','hongkong-flight','lga','regional-traffic','journey','continuous-flight','sichuan-balance','qf32','shuangliu','jfk-city','changi-city','lax-city'];
export function scheduleTestFiles(files){
 const weight=file=>{const i=heavyFiles.findIndex(name=>file.endsWith('/'+name+'.test.mjs'));return i<0?heavyFiles.length:i;};
 return [...files].sort((a,b)=>weight(a)-weight(b)||a.localeCompare(b));
}
export async function runTestFiles(files,{concurrency=2}={}){
 if(process.env.NODE_TEST_CONTEXT)throw Error('The file scheduler must run outside a Node test worker');
 const ordered=scheduleTestFiles(files);
 const events=run({files:ordered.map(file=>resolve(file)),concurrency,isolation:'process'});
 let failed=false;const seen=new Set();
 events.on('test:fail',event=>{failed=true;if(event.file)seen.add(resolve(event.file));});
 events.on('test:pass',event=>{if(event.file)seen.add(resolve(event.file));});
 for await(const text of reporter(events))process.stdout.write(text);
 const missing=ordered.filter(file=>!seen.has(resolve(file)));
 if(missing.length){process.stderr.write('Files produced no test results: '+missing.join(', ')+'\n');failed=true;}
 return !failed;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const [parallel,...files]=process.argv.slice(2);
 if(!files.length||!Number.isInteger(+parallel)||+parallel<1||+parallel>4)throw Error('Usage: run-test-files.mjs CONCURRENCY FILE...');
 if(!await runTestFiles(files,{concurrency:+parallel}))process.exitCode=1;
}
