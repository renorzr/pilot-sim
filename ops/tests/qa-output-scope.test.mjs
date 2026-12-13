import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {link, mkdtemp, readFile, mkdir, writeFile, rm, symlink} from 'node:fs/promises';
import {join} from 'node:path';
import {batchOutput, inspectRuns, startRun} from '../qa/run.mjs';

async function fixture(t) {
  const previous = process.cwd();
  const directory = await mkdtemp(join(previous, '.qa-test-'));
  const originalEnv = Object.fromEntries(['WORKBENCH_SOURCE_DIR', 'WORKBENCH_TICKET_ID', 'GITHUB_WORKSPACE', 'PILOT_QA_RUN_DIR'].map(key => [key, process.env[key]]));
  t.after(async () => {
    process.chdir(previous);
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await rm(directory, {recursive: true, force: true});
  });
  const root = join(directory, 'checkout');
  await mkdir(root);
  const git = (...args) => execFileSync('git', ['-C', root, ...args], {stdio:'ignore'});
  git('init', '-q');
  git('-c','user.name=QA','-c','user.email=qa@example.test','commit','--allow-empty','-qm','Fixture');
  process.chdir(root);
  process.env.WORKBENCH_SOURCE_DIR = root;
  process.env.WORKBENCH_TICKET_ID = 'fixture-ticket';
  delete process.env.GITHUB_WORKSPACE;
  return {root, sibling: join(directory, 'sibling')};
}

test('QA reports are claimed once and isolated to their checkout', async t => {
  const {root, sibling} = await fixture(t);
  await assert.rejects(startRun({root, output: join(sibling, 'qa/runs/wrong')}), /direct child/);
  await assert.rejects(startRun({root, output: join(root, 'qa/runs/nested/child')}), /direct child/);
  process.env.WORKBENCH_SOURCE_DIR = process.cwd() + '/.git';
  await assert.rejects(startRun({root}), /another checkout/);
  process.env.WORKBENCH_SOURCE_DIR = root;
  const output = join(root, 'qa/runs/contention');
  const attempts = await Promise.allSettled([1, 2].map(() => startRun({root, output, kind:'test'})));
  const [run] = attempts.filter(result => result.status === 'fulfilled').map(result => result.value);
  assert.equal(attempts.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal((await inspectRuns(root)).eligible, false);
  process.env.PILOT_QA_RUN_DIR = run.directory;
  assert.equal(await batchOutput(root, 'child'), join(output, 'child'));
  await assert.rejects(batchOutput(root, '../../../outside'), /escapes/);
  await assert.rejects(batchOutput(root, 'run.json'), /reserved/);
  await writeFile(join(root, 'source.wav'), 'original');
  await link(join(root, 'source.wav'), join(output, 'linked.wav'));
  await assert.rejects(batchOutput(root, 'linked.wav'), /link/);
  await rm(join(output, 'linked.wav'));
  await writeFile(join(output, 'report.json'), '{}');
  await run.finish('passed');
  const manifest = JSON.parse(await readFile(join(output, 'run.json')));
  assert.equal(manifest.ticket, 'fixture-ticket');
  assert.equal(manifest.status, 'passed');
  const complete = await inspectRuns(root);
  assert(complete.eligible);
  assert.deepEqual(await inspectRuns(root), complete);
  await writeFile(join(output, 'unregistered.wav'), 'original');
  assert.match((await inspectRuns(root)).skipped[0].reason, /unregistered/);
});

test('workspaces with unknown files, in-use evidence, and unsafe paths are held', async t => {
  const {root, sibling} = await fixture(t);
  await mkdir(sibling);
  await symlink(sibling, join(root, 'qa'), 'dir');
  await assert.rejects(startRun({root}), /Unsafe QA directory/);
  assert.equal((await inspectRuns(root)).eligible, false);
  await rm(join(root, 'qa'));
  const retained = await startRun({root, kind:'preview', retain:[{type:'preview', id:'pending'}]});
  await writeFile(join(retained.directory, '.retain-3c9edb26-8717-429a-a0ee-cf198db5ca45.json'),
    JSON.stringify({type:'browser-target',id:'active'}));
  await retained.finish('passed');
  assert.deepEqual(JSON.parse(await readFile(join(retained.directory, 'run.json'), 'utf8')).retain,
    [{type:'preview', id:'pending'}, {type:'browser-target',id:'active'}]);
  const active = await startRun({root, kind:'paused'});
  await symlink(sibling, join(active.directory, 'redirect'), 'dir');
  await assert.rejects(active.finish('failed'), /Link/);
  await writeFile(join(root, 'qa', 'original.mp3'), 'original');
  const reasons = (await inspectRuns(root)).skipped.map(item => item.reason).join(' ');
  assert.match(reasons, /retained evidence/);
  assert.match(reasons, /unfinished/);
  assert.match(reasons, /Unregistered QA path/);
});
