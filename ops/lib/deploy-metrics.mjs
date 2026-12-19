import {readFileSync} from 'node:fs';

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
  const result={stage,seconds:(performance.now()-start)/1000,readBytes:endRead-read,writeBytes:endWrite-write,...details};
  console.log('PILOT_STAGE '+JSON.stringify(result));
  return result;
 };
}
