import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import {sceneFingerprint} from '../ops/lib/hongkong-fingerprint.mjs';
import {preparePublic} from "../ops/asset-store.mjs";

export default defineConfig(async ({command,mode})=>{
 const env=loadEnv(mode,new URL('.',import.meta.url).pathname,'VITE_');
 const reviewOnly=mode==='hongkong-review';
 const staged=process.env.PILOT_PUBLIC_PREPARED==='1'&&env.VITE_ASSET_ORIGIN==='/_flight-assets';
 let publicDir='public';
 if(reviewOnly)publicDir=false;
 else if(command==='build')publicDir=staged?'.asset-public':await preparePublic({
  includePacks:env.VITE_ASSET_ORIGIN==='',
  localPackBase:env.VITE_ASSET_ORIGIN?.startsWith('/')?env.VITE_ASSET_ORIGIN:undefined
 });
 const hongkongReview=new URL('./hongkong-review.html',import.meta.url).pathname;
 return {
  define:{__HK_SCENE_FINGERPRINT__:JSON.stringify(sceneFingerprint(new URL('../',import.meta.url).pathname))},
  publicDir,
  base:process.env.VITE_BASE_PATH||'/',
  build: {
    outDir: "dist/client",
    rollupOptions: {input: reviewOnly ? {hongkongReview} : {main:new URL("./index.html",import.meta.url).pathname,aircraftReview:new URL("./aircraft-review.html",import.meta.url).pathname,hongkongReview}},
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
  plugins: [react({jsxImportSource:'/src/i18n'})],
};
});
