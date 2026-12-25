import {join,basename} from 'node:path';
import {lstat,rm} from 'node:fs/promises';
import {receipt,seal,workspaceCache} from './asset-cache.mjs';
import {generatorInputs,standDirectory} from '../test-manifest.mjs';
import {sourceDependencies} from './select-tests.mjs';
import {timer} from './deploy-metrics.mjs';

const stable={contentOnly:true,allEntries:true,portable:true};
export class GeneratorCache {
 constructor(context){
  this.context=context;
  this.dependencies=sourceDependencies(context.root,new Set(['three']),{modulesOnly:true});
 }
 async execute(task,run){
  const {script,outputs}=task,{context}=this;
  const start=timer(script),before=context.metrics.sourceBytes,hits=context.metrics.sourceHits;
  const finish=cache=>start({cache,hashBytes:context.metrics.sourceBytes-before,digestHits:context.metrics.sourceHits-hits});
  const path=join(workspaceCache(context.root),'generator-'+basename(script)+'.json');
  let modules;
  try{modules=await this.dependencies(script);}
  catch{
   await rm(path,{force:true});
   const result=await run();
   finish('unresolved dependencies');
   return result;
  }
  const inputs=[...modules,...generatorInputs[script],'game/package.json','game/package-lock.json','ops/lib/generator-cache.mjs',
   'ops/lib/select-tests.mjs','game/node_modules/@babel/parser/package.json'];
  if([...modules].some(file=>file.startsWith('game/src/')&&file.endsWith('.js')))inputs.push('game/node_modules/three');
  const env={task,node:process.env.NODE_OPTIONS,mode:process.env.NODE_ENV,locale:process.env.LANG,tz:process.env.TZ,
   debug:script==='ops/build-hongkong-ground.mjs'?process.env.PILOT_RUNWAY_DEBUG:undefined};
  // Some compilers import their own previous JSON. These paths are verified by
  // the output inventory instead, since changing them is the purpose of a miss.
  const input=()=>context.fingerprint(inputs,env,{...stable,exclude:outputs});
  const inspect=async()=>{
   for(const file of outputs)await lstat(join(context.root,file));
   return context.fingerprint(outputs,{},script==='ops/compile-hongkong-layouts.mjs'?{...stable,exclude:[standDirectory]}:stable);
  };
  const key=await input();
  let {reason,value}=await receipt(path,key);
  if(value){
   try{
    if(value===await inspect()){
     finish('hit');
     return {reused:true};
    }
    reason='output mismatch';
   }catch{reason='output missing or invalid';}
  }
  await rm(path,{force:true});
  const result=await run();
  const output=await inspect();
  if(key!==await input())throw Error('Inputs changed during generation: '+script);
  await seal(path,key,output);
  finish(reason);
  return result;
 }
}
