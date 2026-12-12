import {mkdir,writeFile} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
export default async function*(source){
 const tests=[],diagnostics=[],files=[];let failed=0;
 for await(const event of source){
  if(event.type==='test:complete'&&event.data.file&&resolve(event.data.name)===resolve(event.data.file))files.push({file:event.data.file,milliseconds:event.data.details.duration_ms,passed:event.data.details.passed});
  if(event.type==='test:pass'||event.type==='test:fail'){
   const {name,file,details}=event.data;tests.push({name,file,milliseconds:details.duration_ms,passed:event.type==='test:pass'});
   if(event.type==='test:fail'){failed++;yield 'FAIL '+name+'\n'+(details.error?.stack||JSON.stringify(details.error))+'\n';}
  }
  if(event.type==='test:diagnostic')diagnostics.push(event.data.message);
  if(event.type==='test:stderr'||(event.type==='test:stdout'&&process.env.PILOT_TEST_TRACE==='1'))yield event.data.message;
 }
 if(failed||process.env.PILOT_TEST_TRACE==='1')for(const diagnostic of diagnostics)yield diagnostic+'\n';
 const report={files,diagnostics:failed?diagnostics:[],tests:tests.length,failed,slowest:[...tests].sort((a,b)=>b.milliseconds-a.milliseconds).slice(0,15),cases:tests};
 if(process.env.PILOT_TEST_TIMINGS){await mkdir(dirname(process.env.PILOT_TEST_TIMINGS),{recursive:true});await writeFile(process.env.PILOT_TEST_TIMINGS,JSON.stringify(report,null,2)+'\n');}
 yield `Tests: ${tests.length}, failed: ${failed}\n`;
 for(const t of report.slowest.slice(0,5))yield `${t.milliseconds.toFixed(1)} ms  ${t.name}\n`;
}
