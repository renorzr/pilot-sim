// Run through WORKBENCH_DEPLOY_SCRIPTS_DIR. Publish uses the frozen artifact
// and the Workbench-mapped destination, independently of the source worktree.
import { createReadStream, constants, readFileSync } from 'node:fs';
import {
  mkdir, readFile, writeFile, copyFile, rename, readdir, realpath, stat, lstat, rm,
} from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { resolve, join, dirname } from 'node:path';

const artifact = process.env.WORKBENCH_ARTIFACT_DIR;
const marker = process.env.WORKBENCH_DEPLOYMENT_MANIFEST;
if (!artifact || !marker) throw Error('Workbench deployment environment is missing');

const site = join(artifact, 'site');
const inventoryPath = join(artifact, 'files.json');
const markerName = '.workbench-deployment.json';
const [phase, argument] = process.argv.slice(2);
const requiredFiles = [
  'index.html',
  'aircraft-review.html',
  'assets/aircraft/skyline-a330-uv1.glb',
  'assets/aircraft/skyline-a330-uv1-v2.glb',
  'assets/aircraft/skyline-a330-342-uv1.glb',
  'assets/aircraft/skyline-a330-342-uv1-v2.glb',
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
      const kind = entry.isSymbolicLink() ? await stat(join(root, path)) : entry;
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

const metrics = { hashBytes: 0, clonedBytes: 0, copiedBytes: 0 };
const started = performance.now();
function counters() {
  try {
    return readFileSync('/proc/self/io', 'utf8').split('\n').slice(0, 2).map(line => Number(line.split(' ')[1]));
  } catch { return []; }
}
const [readStart, writeStart] = counters();

let largeRead = Promise.resolve();
async function describeFile(file, path) {
  if ((await stat(file)).size < 8 * 1024 * 1024) return hashFile(file, path);
  const work = largeRead.then(() => hashFile(file, path));
  largeRead = work.catch(() => {});
  return work;
}

async function hashFile(file, path) {
  const hash = createHash('sha256');
  let bytes = 0;
  for await (const chunk of createReadStream(file)) {
    hash.update(chunk);
    bytes += chunk.length;
  }
  metrics.hashBytes += bytes;
  return { path, bytes, sha256: hash.digest('hex') };
}

async function replaceFile(target, write) {
  const next = target + '.' + randomUUID() + '.next';
  try {
    await write(next);
    await rename(next, target);
  } catch (error) {
    await rm(next, { force: true }).catch(() => {});
    throw error;
  }
}

let tryClone = true;
async function copy(source, target, expected) {
  const size = (await stat(source)).size;
  if (expected && expected.bytes !== size) throw Error('Size mismatch: ' + expected.path);
  if (tryClone) {
    try {
      await copyFile(source, target, constants.COPYFILE_FICLONE_FORCE);
      metrics.clonedBytes += size;
      return;
    } catch (error) {
      if (!['ENOTSUP', 'EOPNOTSUPP', 'ENOSYS', 'EXDEV', 'EINVAL', 'ENOTTY'].includes(error.code)) throw error;
      tryClone = false;
    }
  }
  await copyFile(source, target);
  metrics.copiedBytes += size;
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

if (!argument || !['collect', 'publish'].includes(phase))
  throw Error('Usage: local-static-deploy.mjs collect <build-dir> | publish <serve-dir>');

if (phase === 'collect') {
  const source = resolve(process.env.WORKBENCH_SOURCE_DIR, argument);
  await rm(inventoryPath, { force: true });
  const paths = await listFiles(source, true);
  const expected = await checkedFiles(paths);
  const available = new Set(paths);
  for (const path of requiredFiles) {
    if (!available.has(path)) throw Error('Missing required build file: ' + path);
  }
  if (paths.some(path => path === markerName || path.startsWith(markerName + '/') || path.includes('\\'))) throw Error('Build contains the reserved deployment marker');

  // A retried collection replaces only its own generated site and inventory.
  await rm(site, { recursive: true, force: true });
  const inventory = new Array(paths.length);
  const progress = fileProgress(paths.length, '收集文件');
  await progress.run(paths, async (path, index) => {
    const frozen = join(site, path);
    await mkdir(dirname(frozen), { recursive: true });
    await copy(join(source, path), frozen, expected?.get(path));
    inventory[index] = await describeFile(frozen, path);
    if (expected) compare(inventory[index], expected.get(path));
  });
  await checkLocalPacks(inventory);
  await replaceFile(inventoryPath, next => writeFile(next, JSON.stringify(inventory)));
  progress.finish();
  console.log('Collected static build:', inventory.length, 'files');
} else {
  const target = resolve(argument);
  const inventory = JSON.parse(await readFile(inventoryPath, 'utf8'));
  const paths = new Set();
  const expected = new Map();
  if (!(await lstat(site)).isDirectory() || !Array.isArray(inventory)) throw Error('Invalid frozen site');
  for (const item of inventory) {
    const { path, bytes, sha256 } = item;
    if (!Number.isSafeInteger(bytes) || bytes < 0 || !/^[0-9a-f]{64}$/.test(sha256)) throw Error('Invalid inventory record');
    if (typeof path !== 'string' || path === markerName || path.startsWith(markerName + '/') || path.includes('\\') ||
        path.split('/').some(part => !part || part === '.' || part === '..') || paths.has(path))
      throw Error('Invalid path in static inventory: ' + path);
    paths.add(path);
    expected.set(path, item);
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
    await mkdir(dirname(destination), { recursive: true });
    await replaceFile(destination, async next => {
      const record = expected.get(path);
      await copy(path === markerName ? marker : join(site, path), next, record);
      compare(await describeFile(next, path), record);
    });
  }
  await progress.run([...paths], publish);
  await progress.run(['index.html'], publish);
  await progress.run([markerName], publish);
  progress.finish();
  console.log('Published static build:', total, 'files including the deployment marker');
}

const [readEnd, writeEnd] = counters();
console.log('PILOT_STAGE ' + JSON.stringify({
  stage: phase, seconds: (performance.now() - started) / 1000,
  readBytes: readEnd - readStart, writeBytes: writeEnd - writeStart, ...metrics,
}));
