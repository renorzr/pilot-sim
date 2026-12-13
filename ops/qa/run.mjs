import {execFileSync, spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {constants} from 'node:fs';
import {lstat, mkdir, open, readdir, readFile, realpath, rename, writeFile} from 'node:fs/promises';
import {basename, dirname, isAbsolute, join, relative, resolve, sep} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import policy from './policy.json' with {type: 'json'};

export const projectRoot = fileURLToPath(new URL('../../', import.meta.url)).replace(/\/$/, '');
const runIdPattern = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/;
const workbenchPath = /\/workspaces\/[a-f0-9-]{36}\/([a-f0-9-]{36})(?:-integration-[a-f0-9-]{36})?$/;
const git = (root, ...args) => execFileSync('git', ['-C', root, ...args], {encoding: 'utf8'}).trim();
const within = (path, root) => path === root || path.startsWith(root + sep);
const ticketFor = root => root.match(workbenchPath)?.[1] ?? null;
const referencePattern = /^\.retain-[a-f0-9-]{36}\.json$/;
const mountPaths = async () => (await readFile('/proc/self/mountinfo', 'utf8')).split('\n')
  .filter(Boolean).map(line => line.split(' ')[4].replace(/\\([0-7]{3})/g, (_, n) => String.fromCharCode(parseInt(n, 8))));

async function checkout(root) {
  const canonical = await realpath(root);
  if (canonical !== resolve(root) || git(canonical, 'rev-parse', '--show-toplevel') !== canonical) {
    throw new Error('QA requires a canonical checkout root');
  }
  return canonical;
}

async function assertInvocation(root) {
  const {WORKBENCH_SOURCE_DIR, WORKBENCH_TICKET_ID, GITHUB_WORKSPACE} = process.env;
  for (const expected of [WORKBENCH_SOURCE_DIR, GITHUB_WORKSPACE].filter(Boolean)) {
    if (await realpath(expected) !== root) throw new Error('QA script belongs to another checkout');
  }
  if (!within(await realpath(process.cwd()), root)) throw new Error('Invoke the QA script from its own checkout');
  if (WORKBENCH_TICKET_ID && ticketFor(root) && WORKBENCH_TICKET_ID !== ticketFor(root)) {
    throw new Error('QA checkout belongs to another Ticket');
  }
  if (WORKBENCH_TICKET_ID && !WORKBENCH_SOURCE_DIR && (await lstat(join(root, '.git'))).isDirectory()) {
    throw new Error('Use the Ticket checkout for Workbench QA');
  }
}

async function ensureDirectory(path, device, create = false) {
  if (create) await mkdir(path, {mode: 0o700}).catch(error => {
    if (error.code !== 'EEXIST') throw error;
  });
  const stat = await lstat(path);
  if (!stat.isDirectory() || stat.dev !== device || await realpath(path) !== path) {
    throw new Error('Unsafe QA directory: ' + path);
  }
  return stat;
}

async function runsRoot(root, create = false) {
  const directory = join(root, policy.runs);
  const mounts = await mountPaths();
  if (mounts.some(path => path !== root && within(path, join(root, 'qa')))) {
    throw new Error('Mounted QA directory is protected');
  }
  const {dev} = await lstat(root);
  await ensureDirectory(dirname(directory), dev, create);
  await ensureDirectory(directory, dev, create);
  return {directory, dev};
}

async function inventory(directory, dev) {
  const entries = [];
  async function visit(folder) {
    for (const name of (await readdir(folder)).sort()) {
      const path = join(folder, name);
      const key = relative(directory, path);
      if (key === policy.manifest) continue;
      const stat = await lstat(path, {bigint: true});
      if (stat.dev !== BigInt(dev) || (!stat.isDirectory() && (!stat.isFile() || stat.nlink !== 1n))) {
        throw new Error('Link, mounted or special QA entry: ' + key);
      }
      entries.push({
        path: key, type: stat.isDirectory() ? 'directory' : 'file',
        bytes: stat.isDirectory() ? 0 : Number(stat.size),
        allocatedBytes: stat.isDirectory() ? 0 : Number(stat.blocks * 512n),
        identity: [stat.ino, stat.mtimeNs, stat.ctimeNs].map(String)
      });
      if (stat.isDirectory()) await visit(path);
    }
  }
  await visit(directory);
  return entries;
}

async function readManifest(directory) {
  const file = await open(join(directory, policy.manifest), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const info = await file.stat();
    if (!info.isFile() || info.nlink !== 1 || info.size > 32 * 1024 * 1024) {
      throw new Error('Unsafe QA manifest');
    }
    return JSON.parse(await file.readFile('utf8'));
  } finally {
    await file.close();
  }
}

export async function startRun({root = projectRoot, output, kind, inputs = [], retain = []}) {
  root = await checkout(root);
  await assertInvocation(root);
  const base = join(root, policy.runs);
  const directory = output ? resolve(output) : join(base, randomUUID());
  const id = basename(directory);
  if (dirname(directory) !== base || !runIdPattern.test(id)) {
    throw new Error('QA output must be a new direct child of this checkout’s ' + policy.runs);
  }
  const {dev} = await runsRoot(root, true);
  await mkdir(directory, {mode: 0o700});
  const manifest = {
    version: policy.version, id, workspace: root,
    ticket: ticketFor(root) || process.env.WORKBENCH_TICKET_ID || null,
    commit: git(root, 'rev-parse', 'HEAD'), kind, inputs, retain,
    startedAt: new Date().toISOString(), status: 'running'
  };
  const path = join(directory, policy.manifest);
  const serialize = value => JSON.stringify(value, null, 2) + '\n';
  await writeFile(path, serialize(manifest), {flag: 'wx', mode: 0o600});
  return {
    directory,
    async finish(status) {
      if (!policy.terminalStatuses.includes(status)) throw new Error('Invalid QA terminal status');
      await runsRoot(root);
      await ensureDirectory(directory, dev);
      const files = await inventory(directory, dev);
      const references = [...manifest.retain];
      for (const file of files) {
        if (referencePattern.test(file.path)) {
          if (file.type !== 'file' || file.bytes > 4096) throw new Error('Invalid QA retention reference');
          references.push(JSON.parse(await readFile(join(directory, file.path), 'utf8')));
        }
      }
      const temp = join(directory, '.run-' + randomUUID());
      await writeFile(temp, serialize({...manifest, status, files, retain: references, finishedAt: new Date().toISOString()}),
        {flag: 'wx', mode: 0o600});
      await rename(temp, path);
    }
  };
}

// This is evidence for the Workbench reclaimer. Only the reclaimer can
// establish acceptance, deployment, external preview and process eligibility.
export async function inspectRuns(root) {
  root = await checkout(root);
  const runs = [], skipped = [];
  const result = () => ({eligible: skipped.length === 0, runs, skipped,
    allocatedBytes: runs.reduce((sum, run) => sum + run.allocatedBytes, 0)});
  try {
    const qa = join(root, 'qa');
    await ensureDirectory(qa, (await lstat(root)).dev);
    if ((await mountPaths()).includes(qa)) throw new Error('Mounted QA directory is protected');
    if (!(await readdir(qa)).length) return result();
    const {directory, dev} = await runsRoot(root);
    for (const name of await readdir(qa)) {
      if (join(qa, name) !== directory) skipped.push({path: 'qa/' + name, reason: 'Unregistered QA path'});
    }
    for (const name of (await readdir(directory)).sort()) {
      const path = join(directory, name);
      try {
        if (!runIdPattern.test(name)) throw new Error('Invalid run directory');
        await ensureDirectory(path, dev);
        const record = await readManifest(path);
        if (record.version !== policy.version || record.workspace !== root || record.id !== name ||
            (ticketFor(root) && record.ticket !== ticketFor(root)) ||
            !/^[a-f0-9]{40,64}$/.test(record.commit) || !Array.isArray(record.inputs) ||
            !Array.isArray(record.retain)) throw new Error('Invalid run manifest or workspace ownership');
        if (!policy.terminalStatuses.includes(record.status)) throw new Error('Run is unfinished');
        if (record.retain.length) throw new Error('Run has retained evidence or preview references');
        const actual = await inventory(path, dev);
        if (actual.some(file => referencePattern.test(file.path))) throw new Error('Run has retained evidence or preview references');
        if (JSON.stringify(actual) !== JSON.stringify(record.files)) throw new Error('Run files changed or are unregistered');
        runs.push({id: name, allocatedBytes: actual.reduce((sum, file) => sum + file.allocatedBytes, 0)});
      } catch (error) {
        skipped.push({path: relative(root, path), reason: error.message});
      }
    }
  } catch (error) {
    if (error.code !== 'ENOENT' || await lstat(join(root, 'qa')).catch(cause => {
      if (cause.code !== 'ENOENT') throw cause;
      return null;
    })) {
      skipped.push({path: 'qa', reason: error.message});
    }
  }
  return result();
}

export async function batchOutput(root, path = '') {
  const directory = process.env.PILOT_QA_RUN_DIR;
  if (!directory) throw new Error('Run this tool through node ops/qa/run.mjs run -- <command>');
  root = await checkout(root);
  await assertInvocation(root);
  const {directory: base, dev} = await runsRoot(root);
  if (!isAbsolute(directory) || dirname(directory) !== base || !runIdPattern.test(basename(directory))) {
    throw new Error('QA batch belongs to another checkout');
  }
  await ensureDirectory(directory, dev);
  const manifest = await readManifest(directory);
  if (manifest.version !== policy.version || manifest.workspace !== root ||
      manifest.id !== basename(directory) || manifest.status !== 'running') {
    throw new Error('QA batch has no active manifest');
  }
  const destination = resolve(directory, path);
  if (!within(destination, directory)) throw new Error('QA output escapes the batch');
  if (within(destination, join(directory, policy.manifest))) throw new Error('QA manifest is reserved');
  for (let parent = destination; parent !== directory; parent = dirname(parent)) {
    const info = await lstat(parent).catch(error => {
      if (error.code !== 'ENOENT') throw error;
      return null;
    });
    if (info && (info.dev !== dev || (!info.isDirectory() && (!info.isFile() || info.nlink !== 1)) ||
        await realpath(parent) !== parent)) {
      throw new Error('QA output traverses a link, mounted directory or special entry');
    }
  }
  return destination;
}

async function main(args) {
  if (args[0] === 'inspect' && args.length <= 2) {
    const result = await inspectRuns(args[1] || projectRoot);
    console.log(JSON.stringify(result, null, 2));
    if (!result.eligible) process.exitCode = 1;
    return;
  }
  const separator = args.indexOf('--');
  const options = args.slice(1, separator);
  if (args[0] !== 'run' || separator < 1 || !args[separator + 1] ||
      options.length % 2 || options.some((value, index) => index % 2 === 0 && !['--input', '--retain'].includes(value))) {
    throw new Error('Usage: run.mjs inspect [checkout] | run [--input REF] [--retain REF] -- command [args]');
  }
  const values = flag => options.filter((_, index) => index % 2 === 1 && options[index - 1] === flag);
  const [command, ...parameters] = args.slice(separator + 1);
  const run = await startRun({kind: basename(command), inputs: values('--input'), retain: values('--retain')});
  console.log('QA batch:', run.directory);
  try {
    const code = await new Promise((resolve, reject) => {
      const child = spawn(command, parameters, {
        cwd: projectRoot, stdio: 'inherit', env: {...process.env, PILOT_QA_RUN_DIR: run.directory}
      });
      child.once('error', reject);
      child.once('exit', (code, signal) => resolve(code ?? (signal ? 1 : 0)));
    });
    process.exitCode = code;
  } catch (error) {
    process.exitCode = 1;
    throw error;
  } finally {
    await run.finish(process.exitCode ? 'failed' : 'passed');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

let standaloneRun;

export async function finishEvidence(code = process.exitCode) {
  if (!standaloneRun) return;
  const run = standaloneRun;
  standaloneRun = undefined;
  await run.finish(code ? 'failed' : 'passed');
}

export async function retainEvidence(reference) {
  const path = await batchOutput(projectRoot, '.retain-' + randomUUID() + '.json');
  await writeFile(path, JSON.stringify(reference) + '\n', {flag:'wx', mode:0o600});
}

export async function writeEvidence(path, data, options) {
  await writeFile(await batchOutput(projectRoot, path), data, options);
}

// Standalone evidence producers open their own run. When called by the check
// runner or QA wrapper, they inherit its already allocated batch.
export async function evidenceDirectory(kind, path = '', {resume, output, retain = []} = {}) {
  if (!process.env.PILOT_QA_RUN_DIR) {
    const run = await startRun({kind, retain, inputs: resume ? [{type: 'checkpoint', path: resume}] : []});
    standaloneRun = run;
    console.log('QA batch:', run.directory);
    process.once('beforeExit', async code => {
      try {
        await finishEvidence(code);
      } catch (error) {
        console.error(error);
        process.exitCode = 1;
      }
    });
    process.env.PILOT_QA_RUN_DIR = run.directory;
  }
  const directory = await batchOutput(projectRoot, output || path);
  await mkdir(directory, {recursive: true, mode: 0o700});
  if (await realpath(directory) !== directory) throw new Error('Evidence directory traverses a link');
  return directory;
}

export async function previousEvidenceDirectory(runId, path) {
  if (!runIdPattern.test(runId || '')) throw new Error('Set PILOT_QA_RESUME_RUN to the previous QA run ID');
  const {directory: base, dev} = await runsRoot(projectRoot);
  const run = join(base, runId);
  await ensureDirectory(run, dev);
  const record = await readManifest(run);
  if (record.workspace !== projectRoot || record.id !== runId) throw new Error('Previous QA run has a different owner');
  const folder = resolve(run, path);
  if (!within(folder, run)) throw new Error('Previous QA directory escapes the batch');
  await ensureDirectory(folder, dev);
  return folder;
}
