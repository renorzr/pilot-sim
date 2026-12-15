#!/usr/bin/env node
import {execFileSync} from 'node:child_process';
import {cp} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {materialize,verifyLocal} from './asset-store.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const out=join(root,'qa/hongkong-review');
const run=(script,args=[],cwd=root)=>execFileSync(process.execPath,[script,...args],{cwd,stdio:'inherit'});
await materialize({offline:true});
await verifyLocal();
run('ops/compile-hongkong-layouts.mjs');
run('ops/build-hongkong-ground.mjs');
process.env.VITE_ASSET_ORIGIN='';
run('node_modules/vite/bin/vite.js',['build','--mode','hongkong-review','--base','/','--outDir',out,'--emptyOutDir'],join(root,'game'));
for(const path of ['cities/hongkong','cities/pudong','hongkong-3701561','hongkong-review-current','hongkong-review-v2']){
 await cp(join(root,'public/assets',path),join(out,'assets',path),{recursive:true,dereference:true});
}
console.log('Serve with python3 -m http.server 18943 --bind 127.0.0.1 --directory qa/hongkong-review');
