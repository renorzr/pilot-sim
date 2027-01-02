import {prepareRemoteMedia} from './scripts/remote-media.mjs';
import release from './src/asset-packs.js';
import {offlineBuild} from './scripts/offline-build.mjs';
import {execFileSync} from 'node:child_process';
import { defineConfig, loadEnv } from "vite";
import {writeFileSync} from 'node:fs';
import {relative,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import react from "@vitejs/plugin-react";
import {preparePublic} from "../ops/asset-store.mjs";

// Only the local recipe records the real Rollup graph. Nothing is emitted
// into the bundle. A dependency outside the checkout prevents cache reuse.
function recordDependencies(){
 const root=fileURLToPath(new URL('../',import.meta.url));
 let configFiles,game;
 return {
  name:'pilot-local-inputs',
  configResolved(config){configFiles=config.configFileDependencies;game=config.root;},
  writeBundle(){
   const files=new Set();
   for(const id of [...configFiles,...this.getWatchFiles()]){
    if(id.startsWith('\0'))continue;
    // Asset plugins can report root-relative filesystem IDs (including
    // Three's Basis JS/WASM). Validate existence again when keying the graph.
    const path=relative(root,resolve(game,id.split('?')[0]));
    if(path.startsWith('../'))return;
    if(!path.startsWith('game/src/'))files.add(path);
   }
   writeFileSync(new URL('../.cache/local-deploy/vite-inputs.json',import.meta.url),JSON.stringify([...files].sort()),{flag:'wx'});
  },
 };
}

function buildId(){
 try{return execFileSync('git',['rev-parse','--short=12','HEAD'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();}
 catch{return 'build-'+Date.now();}
}

export default defineConfig(async ({command,mode})=>{
 const env=loadEnv(mode,new URL('.',import.meta.url).pathname,'VITE_');
 const staged=process.env.PILOT_PUBLIC_PREPARED==='1'&&env.VITE_ASSET_ORIGIN==='/_flight-assets';
 const split=command==='build'&&staged&&process.env.PILOT_SPLIT_PUBLIC==='1';
 const origin=env.VITE_ASSET_ORIGIN??release.origin;
 const remote=command==='build'&&/^https:\/\//.test(origin)?await prepareRemoteMedia(origin):null;
 let publicDir='public';
 if(command==='build')publicDir=staged||remote?'.asset-public':await preparePublic({
  includePacks:env.VITE_ASSET_ORIGIN==='',
  localPackBase:env.VITE_ASSET_ORIGIN?.startsWith('/')?env.VITE_ASSET_ORIGIN:undefined
 });
 return {
  publicDir,
  define:{__YUNJI_MEDIA__:JSON.stringify(remote?.media??{}),__YUNJI_BUILD__:JSON.stringify(buildId())},
  base:process.env.VITE_BASE_PATH||'/',
  build: {
    copyPublicDir:!split,
    outDir: "dist/client",
    rollupOptions: {input: {main:new URL("./index.html",import.meta.url).pathname,aircraftReview:new URL("./aircraft-review.html",import.meta.url).pathname}},
  },
  optimizeDeps: {
    include: ["react", "react-dom/client"],
  },
  server: {
    host: "0.0.0.0",
    allowedHosts: ["terminal.local"],
    warmup: {
      clientFiles: ["./src/main.jsx"],
    },
  },
  plugins: [remote?.plugin,offlineBuild(env.VITE_ASSET_ORIGIN,remote),split&&recordDependencies(),react({jsxImportSource:'/src/i18n'})],
};
});
