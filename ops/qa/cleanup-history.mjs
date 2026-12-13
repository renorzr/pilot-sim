import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {projectRoot} from './run.mjs';

const result = spawnSync('python3', [
  fileURLToPath(new URL('./cleanup-history.py', import.meta.url)), projectRoot, ...process.argv.slice(2)
], {stdio: 'inherit'});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
