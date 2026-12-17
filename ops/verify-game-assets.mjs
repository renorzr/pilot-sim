// Verify the actual public transport before an entry HTML can reference it.
import {fetchOSS} from './lib/oss-fetch.mjs';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {project,filesUnder,hashFile} from './asset-store.mjs';
import {deployBatch} from './lib/deploy-progress.mjs';
export async function verifyPublishedAssets({directory=resolve(project,'game/dist/client'),origin='https://flight.awsdev.renorzr.top',entry=false,paths}={}){
 paths??=await filesUnder(resolve(directory,'assets'));
 const results=[];
 if(paths.length)await deployBatch(entry?'verify after publication':'verify before publication',paths,async path=>{
  const local=resolve(directory,'assets',path),expected=await hashFile(local),response=await fetchOSS(origin.replace(/\/$/,'')+'/assets/'+path.split('/').map(encodeURIComponent).join('/'),{cache:'no-cache',headers:{'Accept-Encoding':'identity'},signal:AbortSignal.timeout(180000)});
  if(!response.ok)throw Error('Public asset HTTP '+response.status+': '+path);
  const h=createHash('sha256');let bytes=0;for await(const b of response.body){bytes+=b.length;h.update(b);}
  if(h.digest('hex')!==expected)throw Error('Public asset hash mismatch: '+path);
  results.push({path:'assets/'+path,sha256:expected,bytes,etag:response.headers.get('etag'),status:response.status});
 },4);
 let htmlSHA256;
 if(entry){const local=await readFile(resolve(directory,'index.html')),response=await fetchOSS(origin+'/',{cache:'no-cache',signal:AbortSignal.timeout(30000)});if(!response.ok)throw Error('Public entry HTTP '+response.status);const remote=Buffer.from(await response.arrayBuffer());if(!remote.equals(local))throw Error('Public entry differs from tested build');htmlSHA256=createHash('sha256').update(remote).digest('hex');}
 results.sort((a,b)=>a.path.localeCompare(b.path));return{origin,files:results.length,htmlSHA256,results};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){const args=process.argv.slice(2),index=args.indexOf('--report'),report=await verifyPublishedAssets({entry:args.includes('--entry')});if(index>=0)await writeFile(args[index+1],JSON.stringify(report,null,2));console.log('Verified',report.files,'public asset hashes',report.htmlSHA256?'and matching entry HTML':'before entry publication');}
