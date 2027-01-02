import {readFile,readdir,stat,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {digest,hashFile,readLock,routesFor} from '../../ops/asset-store.mjs';

// Only the entry graph and home artwork are installed. Data packs are indexed
// from the lock even when Vite never sees their bytes (split/OSS builds).
export function offlineBuild(origin,remote){
 let config;
 return {
  name:'yunji-offline',apply:'build',enforce:'post',
  configResolved(value){config=value;},
  buildStart(){
   this.addWatchFile(join(config.root,'src/offline/worker.js'));
   this.addWatchFile(join(config.root,'../ops/assets/store-lock.json'));
  },
  // Vite rewrites dynamic preload references after generateBundle.
  async writeBundle({dir},bundle){
   const lock=await readLock(),source=join(config.root,'src/offline/worker.js');
   const worker=await readFile(source,'utf8'),routes=routesFor(lock);
   const files={},shell=new Set(['index.html','assets/brand/home-apron.webp','assets/brand/apron.webp','assets/sky.jpg']);
   const entry=await readFile(join(dir,'index.html'),'utf8');
   for(const [,url] of entry.matchAll(/(?:href|src)="([^"]+)"/g)){
    if(url.startsWith(config.base))shell.add(url.slice(config.base.length));
   }
   for(const item of Object.values(bundle)){
    const path=item.fileName;
    if(path!=='index.html'&&!path.startsWith('assets/'))continue;
    const local=join(dir,path);
    files[path]=[(await stat(local)).size,await hashFile(local)];
   }
   for(const path of shell){
    for(const dependency of bundle[path]?.imports??[])shell.add(dependency);
   }
   for(const pack of lock.packs)for(const file of pack.files)
    files[pack.prefix+file.path]=[file.bytes,file.sha256];
   async function media(prefix){
    for(const item of await readdir(join(config.publicDir,prefix),{withFileTypes:true})){
     const path=prefix+item.name;
     if(item.isDirectory()){
      if(!lock.packs.some(p=>p.prefix===path+'/'))await media(path+'/');
      continue;
     }
     if(files[path])continue;
     const local=join(config.publicDir,path);
     files[path]=[(await stat(local)).size,await hashFile(local)];
    }
   }
   for(const file of remote?.files??[])files[file.path]=[file.bytes,file.sha256];
   await media('assets/');
   for(const path of ['yunji-192.png','yunji-512.png','yunji-maskable.png'])shell.add('assets/brand/'+path);
   for(const path of shell)if(!files[path])throw Error('Missing startup asset '+path);
   // Stamp the HTML before sealing its offline checksum. The input includes
   // the original HTML, so the stamp never depends on its own value.
   const inventory={origin:origin??routes.origin,packs:routes.packs,media:remote?.media,
    files:Object.fromEntries(Object.keys(files).sort().map(path=>[path,files[path]])),shell:[...shell]};
   const build=digest(worker+config.base+JSON.stringify(inventory)).slice(0,12);
   const stamped=entry.replace(/<html\b/,'<html data-build="'+build+'"');
   if(stamped===entry)throw Error('Missing HTML root for diagnostic build ID');
   await writeFile(join(dir,'index.html'),stamped);
   inventory.files['index.html']=[Buffer.byteLength(stamped),digest(stamped)];
   const manifest=JSON.stringify(inventory);
   const hash=digest(manifest),index='assets/offline-'+hash+'.json';
   await writeFile(join(dir,index),manifest);
   const release={id:digest(worker+hash+config.base),hash,index};
   await writeFile(join(dir,'sw.js'),'const release='+JSON.stringify(release)+';\n'+worker);
  },
 };
}
