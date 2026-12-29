// Run through WORKBENCH_DEPLOY_SCRIPTS_DIR. Publish uses the frozen artifact
// and the Workbench-mapped destination, independently of the source worktree.
import { constants, readFileSync, openSync, closeSync, readSync, writeSync, statSync, lstatSync, realpathSync, mkdirSync, copyFileSync, renameSync } from 'node:fs';
import {
  readFile, writeFile, readdir, realpath, stat, lstat, rm,
} from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { resolve, join, dirname } from 'node:path';

const artifact = process.env.WORKBENCH_ARTIFACT_DIR;
const marker = process.env.WORKBENCH_DEPLOYMENT_MANIFEST;
if (!artifact || !marker) throw Error('Workbench deployment environment is missing');

const site = join(artifact, 'site');
const inventoryPath = join(artifact, 'files.json');
const identitiesPath = join(artifact, 'frozen-identities.json');
const markerName = '.workbench-deployment.json';
const [phase, argument] = process.argv.slice(2);
const requiredFiles = [
  'index.html',
  'aircraft-review.html',
  'assets/aircraft/skyline-a330-uv1.glb',
  'assets/aircraft/skyline-a330-uv1-v2.glb',
  'assets/aircraft/skyline-a330-uv1-v3.glb',
  'assets/aircraft/skyline-a330-342-uv1.glb',
  'assets/aircraft/skyline-a330-342-uv1-v2.glb',
  'assets/aircraft/skyline-a330-342-uv1-v3.glb',
];

async function listFiles(root, links = false) {
  const paths = [];
  const ancestors = new Set();
  async function visit(prefix) {
    const directory = join(root, prefix);
    const actual = await realpath(directory);
    if (ancestors.has(actual)) throw Error('Cyclic build directory link: ' + prefix);
    ancestors.add(actual);
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(prefix, entry.name);
      if (entry.isSymbolicLink() && (!links || !path.startsWith('_flight-assets/packs/')))
        throw Error('Unexpected static link: ' + path);
      const kind = entry.isSymbolicLink() ? statSync(join(root, path)) : entry;
      if (entry.isSymbolicLink() && !kind.isFile()) throw Error('Invalid pack link: ' + path);
      if (kind.isDirectory()) await visit(path);
      else if (kind.isFile()) paths.push(path);
      else throw Error('Unsupported build entry: ' + path);
    }
    ancestors.delete(actual);
  }
  await visit('');
  return paths.sort();
}

const metrics = { hashBytes: 0, digestHits: 0, reusedBytes: 0, clonedBytes: 0, copiedBytes: 0 };
const started = performance.now();
function counters() {
  try {
    return readFileSync('/proc/self/io', 'utf8').split('\n').slice(0, 2).map(line => Number(line.split(' ')[1]));
  } catch { return []; }
}
const [readStart, writeStart] = counters();

// Standalone frozen recipe. Each destination owns its inode. Read the bytes
// written back independently, even when the kernel supplied a CoW clone.
const buffer = Buffer.allocUnsafe(256 * 1024);
const directories = new Set();
const proven = new Map();
const noClone = new Set();
const identity = s => [s.dev, s.ino, s.size, s.mtimeNs, s.ctimeNs].join(':');

function ensureDirectory(dir) {
  if (directories.has(dir)) return;
  mkdirSync(dir, {recursive: true});
  if (realpathSync.native(dir) !== dir) throw Error('Unexpected deployment directory link: ' + dir);
  directories.add(dir);
}

function stream(file, path, destination) {
  const fd = openSync(file, 'r');
  const hash = createHash('sha256');
  let out, bytes = 0;
  try {
    if (destination) out = openSync(destination, 'wx');
    for (let n; (n = readSync(fd, buffer));) {
      hash.update(buffer.subarray(0, n));
      bytes += n;
      if (destination) {
        let offset = 0;
        while (offset < n) {
          const count = writeSync(out, buffer, offset, n - offset);
          if (!count) throw Error('Short write: ' + path);
          offset += count;
        }
      }
    }
  } finally {
    closeSync(fd);
    if (out !== undefined) closeSync(out);
  }
  metrics.hashBytes += bytes;
  return {path, bytes, sha256: hash.digest('hex')};
}

function clone(source, target, info) {
  if (noClone.has(info.dev)) return false;
  try {
    copyFileSync(source, target, constants.COPYFILE_FICLONE_FORCE | constants.COPYFILE_EXCL);
    metrics.clonedBytes += Number(info.size);
    return true;
  } catch (error) {
    if (!['ENOTSUP', 'EOPNOTSUPP', 'ENOSYS', 'EXDEV', 'EINVAL', 'ENOTTY'].includes(error.code)) throw error;
    noClone.add(info.dev);
    metrics.cloneFallback = error.code;
    return false;
  }
}

// An interrupted attempt may already have independent files inside this
// release. Never adopt a link, a shared inode, or an unchecked source.
function reusable(source, target, path, expected) {
  if (!expected) return false;
  const file = lstatSync(target, {throwIfNoEntry:false});
  if (!file?.isFile() || file.nlink !== 1 || file.size !== expected.bytes) return false;
  const current = statSync(source, {bigint:true});
  if (!current.isFile() || BigInt(file.ino) === current.ino && BigInt(file.dev) === current.dev) return false;
  if (identity(current) !== expected.identity) compare(stream(source, path), expected);
  const result = stream(target, path);
  if (result.sha256 !== expected.sha256 || result.bytes !== expected.bytes) return false;
  metrics.reusedBytes += file.size;
  return result;
}

function materialize(source, target, path, expected) {
  const before = statSync(source, {bigint:true});
  if (!before.isFile() || expected && expected.bytes !== Number(before.size)) throw Error('Size mismatch: ' + path);
  const key = identity(before);
  let sourceRecord = expected?.identity === key ? expected : proven.get(key);
  if (!clone(source, target, before)) {
    if (sourceRecord) {
      metrics.digestHits++;
      copyFileSync(source, target, constants.COPYFILE_EXCL);
    } else {
      sourceRecord = stream(source, path, target);
    }
    metrics.copiedBytes += Number(before.size);
  }
  if (identity(statSync(source, {bigint:true})) !== key) throw Error('Changed during copy: ' + path);
  const result = stream(target, path);
  if (sourceRecord) compare(result, sourceRecord);
  if (expected) compare(result, expected);
  if (!sourceRecord) proven.set(key, result);
  return result;
}

async function replaceFile(target, write) {
  const next = target + '.' + randomUUID() + '.next';
  try {
    await write(next);
    renameSync(next, target);
  } catch (error) {
    await rm(next, { force: true }).catch(() => {});
    throw error;
  }
}

function compare(actual, expected) {
  if (!expected || actual.bytes !== expected.bytes || actual.sha256 !== expected.sha256)
    throw Error('Static checksum mismatch: ' + actual.path);
}

async function checkedFiles(paths) {
  if (process.env.PILOT_LOCAL_BUILD !== '1') return;
  const path = join(process.env.WORKBENCH_SOURCE_DIR, '.cache/local-deploy/checked.json');
  const { key, value, checksum } = JSON.parse(await readFile(path, 'utf8'));
  if (key !== 'checked-site' || createHash('sha256').update(JSON.stringify([key, value])).digest('hex') !== checksum)
    throw Error('Invalid checked site receipt');
  const expected = new Map(value.map(file => [file.path, file]));
  if (expected.size !== paths.length || paths.some(name => !expected.has(name)))
    throw Error('Checked site file list changed');
  return expected;
}
const batchSize = 100;
const concurrency = 4;

function fileProgress(total, label) {
  let completed = 0;
  let reported = 0;
  const report = () => {
    console.log('WORKBENCH_PROGRESS ' + JSON.stringify({ completed, total, label }));
    reported = completed;
  };
  return {
    async run(paths, operation) {
      let offset = 0;
      while (offset < paths.length) {
        // Stop at a batch boundary so each progress line counts completed files.
        const count = Math.min(concurrency, batchSize - completed % batchSize);
        const group = paths.slice(offset, offset + count);
        const results = await Promise.allSettled(
          group.map((path, index) => operation(path, offset + index)),
        );
        completed += results.filter(result => result.status === 'fulfilled').length;
        const failure = results.find(result => result.status === 'rejected');
        if (failure) {
          if (completed > reported) report();
          throw failure.reason;
        }
        if (completed % batchSize === 0 && completed < total) report();
        offset += group.length;
      }
    },
    finish() {
      report();
    },
  };
}

async function checkLocalPacks(inventory) {
  const localPackBase = process.env.VITE_ASSET_ORIGIN;
  if (!localPackBase?.startsWith('/')) return;

  const lock = JSON.parse(await readFile(join(process.env.WORKBENCH_SOURCE_DIR, 'ops/assets/store-lock.json'), 'utf8'));
  const indexed = new Map(inventory.map(item => [item.path, item]));
  let count = 0;
  for (const pack of lock.packs) {
    for (const file of pack.files) {
      const path = localPackBase.replace(/^\/|\/$/g, '') + '/packs/' + pack.prefix.slice(7) + pack.sha256 + '/' + file.path;
      const actual = indexed.get(path);
      if (!actual) throw Error('Missing versioned local asset: ' + path);
      if (actual.sha256 !== file.sha256 || actual.bytes !== file.bytes) throw Error('Local pack hash mismatch: ' + path);
      if (indexed.has(pack.prefix + file.path)) throw Error('Unversioned pack alias in deployment: ' + pack.prefix + file.path);
      count++;
    }
  }
  console.log('Checked', count, 'content-pinned local pack files under', localPackBase);
}

if (phase !== 'verify' && (!argument || !['collect', 'publish'].includes(phase)))
  throw Error('Usage: local-static-deploy.mjs collect <build-dir> | publish <serve-dir> | verify');

if (phase === 'verify') {
  // The backend checks the public entry and full marker after this smoke test.
  const response = await fetch(new URL('/aircraft-review.html', process.env.WORKBENCH_DEPLOY_URL), {
    headers: {'cache-control': 'no-cache'}, signal: AbortSignal.timeout(20000), redirect: 'error',
  });
  if (!response.ok || !Buffer.from(await response.arrayBuffer()).equals(await readFile(join(site, 'aircraft-review.html'))))
    throw Error('Public aircraft review differs from the frozen build');
} else if (phase === 'collect') {
  const source = resolve(process.env.WORKBENCH_SOURCE_DIR, argument);
  await rm(inventoryPath, { force: true });
  const paths = await listFiles(source, true);
  const expected = await checkedFiles(paths);
  const available = new Set(paths);
  for (const path of requiredFiles) {
    if (!available.has(path)) throw Error('Missing required build file: ' + path);
  }
  if (paths.some(path => path === markerName || path.startsWith(markerName + '/') || path.includes('\\'))) throw Error('Build contains the reserved deployment marker');

  // Reuse only this artifact's partial site, and only when its entire tree
  // consists of expected regular files. Clear unknown entries before copying.
  let retry = false;
  try {
    retry = expected && (await lstat(site)).isDirectory() &&
      (await listFiles(site)).every(path => available.has(path));
  } catch { /* Start clean below. */ }
  if (!retry) await rm(site, { recursive: true, force: true });
  const inventory = new Array(paths.length);
  const identities = new Array(paths.length);
  const progress = fileProgress(paths.length, '收集文件');
  await progress.run(paths, async (path, index) => {
    const frozen = join(site, path);
    ensureDirectory(dirname(frozen));
    const input = join(source, path), record = expected?.get(path);
    inventory[index] = retry && reusable(input, frozen, path, record);
    if (!inventory[index]) {
      if (retry) await rm(frozen, {force:true, recursive:true});
      inventory[index] = materialize(input, frozen, path, record);
    }
    identities[index] = identity(statSync(frozen, {bigint:true}));
  });
  await checkLocalPacks(inventory);
  // Optional hints, never the authority. Old artifacts and changed inodes
  // use the streaming fallback. files.json remains the final commit point.
  await replaceFile(identitiesPath, next => writeFile(next, JSON.stringify(identities)));
  await replaceFile(inventoryPath, next => writeFile(next, JSON.stringify(inventory)));
  progress.finish();
  console.log('Collected static build:', inventory.length, 'files');
} else {
  const target = resolve(argument);
  const inventory = JSON.parse(await readFile(inventoryPath, 'utf8'));
  const paths = new Set();
  const expected = new Map();
  if (!(await lstat(site)).isDirectory() || !Array.isArray(inventory)) throw Error('Invalid frozen site');
  let identities;
  try {
    if ((await lstat(identitiesPath)).isFile() && (await stat(identitiesPath)).size < 8 * 1024 * 1024)
      identities = JSON.parse(await readFile(identitiesPath, 'utf8'));
  } catch { /* The independently verified destination must match files.json. */ }
  for (const [index,item] of inventory.entries()) {
    const { path, bytes, sha256 } = item;
    if (!Number.isSafeInteger(bytes) || bytes < 0 || !/^[0-9a-f]{64}$/.test(sha256)) throw Error('Invalid inventory record');
    if (typeof path !== 'string' || path === markerName || path.startsWith(markerName + '/') || path.includes('\\') ||
        path.split('/').some(part => !part || part === '.' || part === '..') || paths.has(path))
      throw Error('Invalid path in static inventory: ' + path);
    paths.add(path);
    expected.set(path, {...item, identity: Array.isArray(identities) ? identities[index] : undefined});
  }
  const frozen = await listFiles(site);
  if (frozen.length !== paths.size || frozen.some(path => !paths.has(path)) || requiredFiles.some(path => !paths.has(path)))
    throw Error('Frozen site inventory mismatch');
  const version = await readFile(marker);
  metrics.hashBytes += version.length;
  JSON.parse(version);
  expected.set(markerName, { bytes: version.length, sha256: createHash('sha256').update(version).digest('hex') });
  if (!paths.delete('index.html')) throw Error('Static inventory is missing index.html');

  const total = inventory.length + 1; // Includes the deployment marker.
  const progress = fileProgress(total, '发布文件');
  async function publish(path) {
    const destination = join(target, path);
    ensureDirectory(dirname(destination));
    const record = expected.get(path);
    const input = path === markerName ? marker : join(site, path);
    if (path !== markerName && !path.endsWith('.html') && reusable(input, destination, path, record)) return;
    await replaceFile(destination, async next => {
      materialize(input, next, path, record);
    });
  }
  const entries = [...paths].filter(path => path.endsWith('.html'));
  await progress.run([...paths].filter(path => !path.endsWith('.html')), publish);
  await progress.run(entries, publish);
  await progress.run(['index.html'], publish);
  await progress.run([markerName], publish);
  progress.finish();
  console.log('Published static build:', total, 'files including the deployment marker');
}

const [readEnd, writeEnd] = counters();
console.log('PILOT_STAGE ' + JSON.stringify({
  stage: phase, deploymentId: process.env.WORKBENCH_DEPLOYMENT_ID, processMaxRssKiB: process.resourceUsage().maxRSS, seconds: (performance.now() - started) / 1000,
  readBytes: readEnd - readStart, writeBytes: writeEnd - writeStart, ...metrics,
}));
