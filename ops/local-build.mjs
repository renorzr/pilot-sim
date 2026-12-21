// Workbench build only. Keep npm ci as the locked, clean toolchain boundary.
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
import {workspaceCache} from './lib/asset-cache.mjs';
import {timer} from './lib/deploy-metrics.mjs';

const env={...process.env,PILOT_ASSET_CACHE:workspaceCache(process.cwd()),PILOT_LOCAL_BUILD:'1',VITE_ASSET_ORIGIN:'/_flight-assets'};
function run(stage,command,...args){
 const finish=timer(stage);
 const result=spawnSync(command,args,{stdio:'inherit',env});
 finish({status:result.status});
 if(result.error)throw result.error;
 if(result.status!==0)process.exit(result.status??1);
}
run('dependencies','npm','--prefix','game','ci','--include=dev');
run('sites-total','npm','--prefix','game','run','test:sites');
run('freeze',process.execPath,resolve(env.WORKBENCH_DEPLOY_SCRIPTS_DIR,'local-static-deploy.mjs'),'collect','game/dist/client');
