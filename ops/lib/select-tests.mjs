import {readFile,readdir} from 'node:fs/promises';
import {resolve,dirname,posix} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createRequire,isBuiltin} from 'node:module';
const {parse}=createRequire(new URL('../../game/package.json',import.meta.url))('@babel/parser');
import {testFiles,toolingFiles,domains,siteFile,allSuiteFiles} from '../test-manifest.mjs';
const registered=()=>allSuiteFiles;
export async function inventory(root){
 const found=[];
 const visit=async dir=>{
  for(const entry of await readdir(resolve(root,dir),{withFileTypes:true})){
   const path=dir+'/'+entry.name;
   if(entry.isDirectory()){
    if(!['node_modules','dist','coverage','qa','.git','__pycache__'].includes(entry.name))await visit(path);
   }else if(/\.(?:test|spec)\.(?:[cm]?[jt]s|[jt]sx)$/.test(entry.name))found.push(path);
  }
 };
 for(const dir of ['game/tests','ops/tests'])await visit(dir);
 found.sort();
 const expected=new Set(registered()),actual=new Set(found);
 return {unregistered:found.filter(f=>!expected.has(f)),missing:[...expected].filter(f=>!actual.has(f))};
}
export function selectDomain(domain){
 if(!domains.includes(domain))throw Error('Unknown domain: '+domain+'; choose '+domains.join(', '));
 return domain==='tooling'?toolingFiles:domain==='hosting'?[siteFile,'game/tests/urls.test.mjs']:testFiles.filter(t=>t.domain===domain).map(t=>t.file);
}
export function changedPaths(root,base){
 const git=args=>execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trimEnd();
 // No shell interpolation. --no-renames represents a rename as BOTH deletion
 // and addition, so the old dependency and new dependency are both selected.
 const commit=git(['rev-parse','--verify',(base||'origin/main')+'^{commit}']);
 const anchor=base?commit:git(['merge-base','HEAD',commit]);
 return {base:anchor,paths:[...new Set([...git(['diff','--name-only','-z','--no-renames',anchor,'--']).split('\0'),...git(['ls-files','--others','--exclude-standard','-z']).split('\0')].filter(Boolean))]};
}
// With no package allowlist, reject bare imports other than Node builtins.
// The deployment cache must never guess the inputs of a third-party module.
export function sourceDependencies(root,packages=new Set(),{modulesOnly=false}={}){
  const graph=new Map();
  async function directDependencies(file){
   if(graph.has(file))return graph.get(file);
   const text=await readFile(resolve(root,file),'utf8'),ast=parse(text,{sourceType:'module',plugins:['jsx','importAttributes']}),deps=new Set();
   const literal=node=>node?.type==='StringLiteral'?node.value:node?.type==='TemplateLiteral'&&!node.expressions.length?node.quasis[0].value.cooked:null;
   const add=(node,{url=false}={})=>{
    let spec=literal(node);if(spec===null)throw Error('Unresolved import: '+file);
    if(url&&!spec.startsWith('.')){if(/^[a-z]+:|^\//i.test(spec))throw Error('Unresolved absolute source URL: '+file);spec='./'+spec;}
    if(!spec.startsWith('.')){
     const name=spec.startsWith('@')?spec.split('/').slice(0,2).join('/'):spec.split('/')[0];
     if(!isBuiltin(spec)&&!packages.has(name))throw Error('Unknown module/alias dependency: '+file+': '+spec);
     return;
    }
    const target=posix.normalize(posix.join(posix.dirname(file),spec.split(/[?#]/)[0]));
    if(target.startsWith('../')||posix.isAbsolute(target))throw Error('Dependency escapes source root: '+file);
    deps.add(target);
   };
   const visit=node=>{
    if(!node||typeof node!=='object')return;
    if(['ImportDeclaration','ExportNamedDeclaration','ExportAllDeclaration'].includes(node.type)&&node.source)add(node.source);
    if(node.type==='ImportExpression')add(node.source);
    if(node.type==='CallExpression'&&(node.callee.type==='Import'||node.callee.type==='Identifier'&&node.callee.name==='require'))add(node.arguments[0]);
    // Literal source/data URLs also cover source-text assertions (for example
    // JSX panels), which are not JavaScript import statements.
    if(!modulesOnly&&node.type==='NewExpression'&&node.callee.name==='URL'&&node.arguments[1]?.type==='MemberExpression'&&node.arguments[1].object.type==='MetaProperty'){
     const first=node.arguments[0];
     if(literal(first)!==null)add(first,{url:true});
     else {
      const prefix=value=>value?.type==='BinaryExpression'&&value.operator==='+'?prefix(value.left):value?.type==='TemplateLiteral'?value.quasis[0].value.cooked:literal(value);
      const scope=prefix(first);if(!scope)throw Error('Unresolved source URL: '+file);
      // A variable suffix is scoped by its literal parent directory. A scope
      // ending inside a filename cannot be resolved safely.
      const directory=scope.slice(0,scope.lastIndexOf('/')+1);if(!directory)throw Error('Unresolved source URL: '+file);
      add({type:'StringLiteral',value:directory},{url:true});
     }
    }
    // A module worker with an explicit import.meta URL is a known edge.
    // Other worker construction has no safe source-relative interpretation.
    if(node.type==='NewExpression'&&node.callee.type==='Identifier'&&['Worker','SharedWorker'].includes(node.callee.name)){
     const url=node.arguments[0];
     if(url?.type==='NewExpression'&&url.callee.name==='URL'&&url.arguments[1]?.type==='MemberExpression'&&url.arguments[1].object.type==='MetaProperty')add(url.arguments[0],{url:true});
     else throw Error('Unresolved worker dependency: '+file);
    }
    for(const [key,value]of Object.entries(node))if(!['loc','extra','comments'].includes(key)){if(Array.isArray(value))value.forEach(visit);else if(value&&typeof value==='object')visit(value);}
   };
   visit(ast);graph.set(file,deps);return deps;
  }
  async function dependencies(file,seen=new Set()){
   if(seen.has(file))return seen;seen.add(file);
   for(const dep of await directDependencies(file)){if(/\.(?:js|mjs|jsx)$/.test(dep))await dependencies(dep,seen);else seen.add(dep);}
   return seen;
  }
  return dependencies;
}

export async function selectChanged(root,{base,paths}={}){
 const all=allSuiteFiles;
 const full=reason=>({files:all,full:true,reason});
 try{
  const state=await inventory(root);
  if(state.unregistered.length||state.missing.length)return {files:[...new Set([...all,...state.unregistered])].filter(file=>!state.missing.includes(file)),full:true,reason:'manifest inventory mismatch'};
  if(!paths)paths=changedPaths(root,base).paths;
  if(!paths.length)return {files:[],full:false,reason:'no changes'};
  // These sources define shared physical, navigation, contact and state rules.
  if(paths.some(p=>/^game\/src\/(flight\.js|sim\/|missions\/|terrain\/|airports\/registry|aircraft\/registry)/.test(p)))return full('shared simulation/navigation/contact dependency');
  let packageConfig={};try{packageConfig=JSON.parse(await readFile(resolve(root,'game/package.json'),'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
  const packages=new Set([...Object.keys(packageConfig.dependencies||{}),...Object.keys(packageConfig.devDependencies||{})]);
  const known=new Set(registered()),dependencies=sourceDependencies(root,packages);
  // Scope analysis to a known source/test edit. Everything else (including
  // deletion, public data, lockfiles and new tests) falls back rather than guesses.
  for(const path of paths){
   if(!known.has(path)&&!/^game\/src\/.+\.(js|json|jsx)$/.test(path))return full('unknown changed path: '+path);
   await readFile(resolve(root,path));
  }
  const selected=new Set();
  for(const test of all){
   const deps=await dependencies(test);if(paths.some(p=>deps.has(p)||[...deps].some(d=>d==='.'||d==='./'||p.startsWith(d.endsWith('/')?d:d+'/'))))selected.add(test);
  }
  if(!selected.size)return full('no registered dependent test');
  return {files:[...selected],full:false,reason:'transitive source dependencies'};
 }catch(error){return full('selection fallback: '+error.message.split('\n')[0]);}
}
