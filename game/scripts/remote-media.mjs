import {readFile,writeFile,mkdir,copyFile,rm} from 'node:fs/promises';
import {join,dirname,extname} from 'node:path';
import {project} from '../../ops/asset-store.mjs';

export async function prepareRemoteMedia(origin){
 const {files}=JSON.parse(await readFile(join(project,'ops/assets/media-lock.json')));
 const media=Object.fromEntries(files.map(f=>[f.path,'media/'+f.sha256+extname(f.path)]));
 const url=path=>{
  if(!media[path])throw Error('Missing media: '+path);
  return origin.replace(/\/$/,'')+'/'+media[path];
 };
 const source=join(project,'public/assets'),out=join(project,'game/.asset-public/assets');
 await rm(dirname(out),{recursive:true,force:true});
 const basis='aircraft/basis/three-0.187.0';
 await mkdir(join(out,basis),{recursive:true});
 for(const name of ['basis_transcoder.js','basis_transcoder.wasm'])
  await copyFile(join(source,basis,name),join(out,basis,name));
 await mkdir(join(out,'brand'));
 const manifest=JSON.parse(await readFile(join(source,'brand/yunji.webmanifest')));
 for(const icon of manifest.icons)icon.src=url('assets/brand/'+icon.src);
 await writeFile(join(out,'brand/yunji.webmanifest'),JSON.stringify(manifest));
 const review=await readFile(join(source,'brand/review.html'),'utf8');
 await writeFile(join(out,'brand/review.html'),review.replace(/(src|href)="([^"]+\.svg)"/g,(_,attr,name)=>attr+'="'+url('assets/brand/'+name)+'"'));
 return {media,files,plugin:{name:'remote-brand',transformIndexHtml:{order:'pre',handler(html){
  return html.replace(/href="\/(assets\/brand\/[^"]+\.(?:svg|png))"/g,(_,path)=>'href="'+url(path)+'"');
 }}}};
}
