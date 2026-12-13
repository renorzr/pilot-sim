import {lstat, readdir, readFile, realpath} from 'node:fs/promises';
import {extname, join, relative, resolve} from 'node:path';
import lock from '../assets/qa-source-lock.json' with {type: 'json'};
import {projectRoot} from './run.mjs';

const migrated = new Set(lock.sources.map(file => file.legacy));
const sources = /(?:^|\/)(?:source|raw|originals?|inputs?|backups)(?:\/|$)|\.osm\.pbf$|\.(?:csv|pdf|tif|prj|shp|dbf|flac)$/i;
const generated = /(?:^|\/)(?:dist|release|artifact|build|node_modules)(?:\/|$)|\.(?:wasm|pyc|tgz)$/i;
const tools = new Set(['.sh', '.mjs', '.py', '.js', '.jsx', '.ts']);
const evidence = new Set(['.log', '.memory', '.exit', '.png', '.jpg', '.webp', '.jsonl', '.webm', '.wav', '.mp3']);
const root = await realpath(resolve(process.argv[2] || projectRoot));
const qa = join(root, 'qa');
const entries = [];
const mounts = new Set((await readFile('/proc/self/mountinfo', 'utf8')).split('\n').filter(Boolean)
  .map(line => line.split(' ')[4].replace(/\\([0-7]{3})/g, (_, n) => String.fromCharCode(parseInt(n, 8)))));
const dev = (await lstat(root, {bigint: true})).dev;

async function scan(path) {
  const stat = await lstat(path, {bigint: true});
  const name = relative(qa, path);
  const blocked = mounts.has(path) || stat.dev !== dev || stat.isSymbolicLink() ||
    (!stat.isDirectory() && (!stat.isFile() || stat.nlink !== 1n));
  if (stat.isDirectory() && !blocked) {
    for (const entry of (await readdir(path)).sort()) await scan(join(path, entry));
    return;
  }
  const extension = extname(name);
  let category = 'unclassified';
  if (blocked) category = 'protected-filesystem-entry';
  else if (name.startsWith('runs/')) category = 'managed-run';
  else if (migrated.has(name)) category = 'migrated-authoring-input';
  else if (sources.test(name)) category = 'possible-original-source';
  else if (generated.test(name)) category = 'generated-build';
  else if (tools.has(extension)) category = 'legacy-code';
  else if (evidence.has(extension)) category = 'possible-temporary-evidence';
  entries.push({path: name, category, bytes: Number(stat.size), allocatedBytes: Number(stat.blocks * 512n),
    identity: [stat.dev, stat.ino, stat.mtimeNs, stat.ctimeNs].map(String)});
}

try {
  await scan(qa);
} catch (error) {
  if (error.code !== 'ENOENT' || error.path !== qa) throw error;
}
const categories = {};
for (const item of entries) {
  const total = categories[item.category] ??= {files: 0, bytes: 0, allocatedBytes: 0};
  total.files++;
  total.bytes += item.bytes;
  total.allocatedBytes += item.allocatedBytes;
}
console.log(JSON.stringify({version: 1, checkout: root, categories, entries}, null, 2));
