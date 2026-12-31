import {readFileSync,readdirSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {createRequire} from 'node:module';

const gameRequire=createRequire(new URL('../../game/package.json',import.meta.url));
const stable={contentOnly:true,allEntries:true,portable:true};

// Rollup watches application dependencies, but its own compiler, esbuild,
// Babel and plugins run outside that graph. Include their installed closures.
function compilerPackages(root){
 const {packages}=JSON.parse(readFileSync(join(root,'game/package-lock.json')));
 const names=new Set();
 function visit(name){
  if(names.has(name))return;
  names.add(name);
  const info=packages['node_modules/'+name];
  if(!info)return;
  for(const dep of Object.keys({...info.dependencies,...info.optionalDependencies,...info.peerDependencies}))visit(dep);
 }
 visit('vite');visit('@vitejs/plugin-react');
 return [...names].map(name=>'game/node_modules/'+name);
}

// Public URLs in HTML, styles and modules may affect asset resolution even
// when Rollup did not watch the file (including a previously absent file).
function referenced(root,media,env){
 const refs=new Set();
 function scan(source){
  for(const match of source.matchAll(/assets\/[^"'\s`?#)]+/g))refs.add(match[0]);
  return /import\.meta\.glob|new URL\(\s*`[^`]*\$\{/.test(source);
 }
 if(scan(JSON.stringify(env)))return media;
 for(const file of ['index.html','aircraft-review.html',...readdirSync(join(root,'game/src'),{recursive:true}).map(f=>'src/'+f)]){
  if(/\.(?:[cm]?[jt]sx?|html|css|scss|less|vue)$/.test(file)&&scan(readFileSync(join(root,'game',file),'utf8')))return media;
 }
 return media.filter(({path})=>refs.has(path)||refs.has(encodeURI(path)));
}

export async function viteFingerprint(context,task,media,paths){
 const {root}=context;
 if(!Array.isArray(paths)||!paths.length)return null;
 for(const path of paths){
  if(typeof path!=='string'||!/^(?:game|ops)\//.test(path)||path.includes('\\')||
   path.split('/').some(part=>!part||part==='.'||part==='..'))return null;
  if(!statSync(join(root,path),{throwIfNoEntry:false})?.isFile())return null;
 }
 const game=join(root,'game');
 const vite=gameRequire('vite').loadEnv('production',game,'VITE_');
 const opts=['NODE_ENV','NODE_OPTIONS','BROWSERSLIST','BROWSERSLIST_ENV','VITE_BASE_PATH','LANG','TZ','ESBUILD_BINARY_PATH'];
 if(process.env.ESBUILD_BINARY_PATH||process.env.BROWSERSLIST_CONFIG)return null;
 const inputs=['game/src','game/index.html','game/aircraft-review.html','game/vite.config.mjs',
  'game/package.json','game/package-lock.json','game/node_modules/.package-lock.json','ops/lib/vite-inputs.mjs',
  'ops/run-checks.mjs','ops/lib/local-site.mjs','ops/lib/site-files.mjs',
  ...readdirSync(game).filter(file=>/^(?:postcss\.config\.|\.postcssrc|vite\.config\.|tsconfig\.)/.test(file)).map(file=>'game/'+file),
  ...['.env','.env.local','.env.production','.env.production.local','tsconfig.json','jsconfig.json','.browserslistrc'].map(f=>'game/'+f),
  ...compilerPackages(root),...paths];
 for(const file of paths){
  const pkg=file.match(/^game\/node_modules\/(?:@[^/]+\/)?[^/]+\//);
  if(pkg)inputs.push(pkg[0]+'package.json');
 }
 // The offline plugin hashes all staged media, including dynamic URLs.
 const used=paths.includes('game/scripts/offline-build.mjs')?media:referenced(root,media,vite);
 return context.fingerprint(inputs,{task,vite,media:used,environment:opts.map(k=>process.env[k])},stable);
}
