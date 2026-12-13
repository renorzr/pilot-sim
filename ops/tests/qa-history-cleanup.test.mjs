import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {cp, lstat, mkdir, mkdtemp, readFile, rm, symlink, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {projectRoot} from '../qa/run.mjs';

test('legacy cleanup is explicit, identity-bound, scoped and idempotent', async t => {
  const root = await mkdtemp(join(projectRoot, '.qa-history-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  execFileSync('git', ['init', '-q', root]);
  await cp(join(projectRoot, 'ops/qa'), join(root, 'ops/qa'), {recursive: true});
  await mkdir(join(root, 'qa/raw'), {recursive:true});
  await mkdir(join(root, 'resources'));
  await writeFile(join(root, 'resources/original.wav'), 'formal');
  await writeFile(join(root, 'qa/delete.log'), 'temporary');
  await writeFile(join(root, 'qa/changed.png'), 'before');
  await writeFile(join(root, 'qa/preview.png'), 'retained');
  await writeFile(join(root, 'qa/tracked.png'), 'tracked author input');
  execFileSync('git', ['-C', root, 'add', 'qa/tracked.png']);
  await writeFile(join(root, 'qa/raw/original.wav'), 'source');
  await symlink(join(root, 'resources'), join(root, 'qa/redirect'), 'dir');

  const approved = [];
  for (const path of ['delete.log','changed.png','preview.png','tracked.png','raw/original.wav','redirect/original.wav','../resources/original.wav']) {
    const stat = await lstat(join(root,'qa',path), {bigint:true});
    approved.push({path, identity:[stat.dev,stat.ino,stat.mtimeNs,stat.ctimeNs].map(String)});
  }
  const approval = join(root,'approval.json');
  await writeFile(approval, JSON.stringify({version:1, checkout:root, protected:['preview.png'], approved}));
  await writeFile(join(root, 'qa/changed.png'), 'after');
  const invoke = (...args) => JSON.parse(execFileSync(process.execPath,
    ['ops/qa/cleanup-history.mjs','--approval',approval,...args], {cwd:root, encoding:'utf8'}));
  const preview = invoke();
  assert.equal(preview.releasedBytes, 0);
  assert(preview.results[0].candidateBytes > 0);
  assert.equal(await readFile(join(root,'qa/delete.log'),'utf8'),'temporary');
  assert.throws(() => invoke('--apply'), /exclusive maintenance window/);
  const applied = invoke('--apply','--quiescent');
  assert(applied.releasedBytes > 0);
  assert.equal(applied.results.filter(item => item.releasedBytes).length, 1);
  assert.equal(await readFile(join(root,'qa/changed.png'),'utf8'),'after');
  assert.equal(await readFile(join(root,'qa/raw/original.wav'),'utf8'),'source');
  assert.equal(await readFile(join(root,'qa/preview.png'),'utf8'),'retained');
  assert.equal(await readFile(join(root,'qa/tracked.png'),'utf8'),'tracked author input');
  assert.equal(await readFile(join(root,'resources/original.wav'),'utf8'),'formal');
  assert.equal(invoke('--apply','--quiescent').releasedBytes, 0);
});
