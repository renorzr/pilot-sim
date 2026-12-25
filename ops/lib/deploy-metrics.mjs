import {statfsSync,readFileSync} from 'node:fs';

export function deploymentMetrics(){
 let availableBytes;
 try{
  const disk=statfsSync(process.env.WORKBENCH_ARTIFACT_DIR||'.');
  availableBytes=disk.bavail*disk.bsize;
 }catch{ /* Telemetry must not affect build success. */ }
 return {deploymentId:process.env.WORKBENCH_DEPLOYMENT_ID,
  runId:process.env.PILOT_QA_RUN_DIR?.split('/').at(-1),processMaxRssKiB:process.resourceUsage().maxRSS,availableBytes};
}

// Linux includes waited-for children. These are logical counters, not disk traffic.
function io(){
 try {
  const data=readFileSync('/proc/self/io','utf8');
  return ['rchar','wchar'].map(name=>Number(data.match(new RegExp(name+': (\\d+)'))[1]));
 }catch{return [];}
}
export function timer(stage){
 const start=performance.now(),[read,write]=io();
 return (details={})=>{
  const [endRead,endWrite]=io();
  const result={stage,...deploymentMetrics(),seconds:(performance.now()-start)/1000,readBytes:endRead-read,writeBytes:endWrite-write,...details};
  console.log('PILOT_STAGE '+JSON.stringify(result));
  return result;
 };
}
