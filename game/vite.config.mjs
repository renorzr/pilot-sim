import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import {preparePublic} from "../ops/asset-store.mjs";

export default defineConfig(async ({command,mode})=>{
 const env=loadEnv(mode,new URL('.',import.meta.url).pathname,'VITE_');
 return {
  publicDir: command === "build" ? await preparePublic({includePacks:env.VITE_ASSET_ORIGIN===''}):"public",
  base:process.env.VITE_BASE_PATH||'/',
  build: {
    outDir: "dist/client",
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
