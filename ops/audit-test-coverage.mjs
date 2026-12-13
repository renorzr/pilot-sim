#!/usr/bin/env node
// Reproduce the historical consolidation audit between its two fixed snapshots.
import {createRequire} from 'node:module';
import {writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {evidenceDirectory, projectRoot} from './qa/run.mjs';
const require=createRequire(new URL('../game/package.json',import.meta.url)),{parse}=require('@babel/parser');
const sha=text=>createHash('sha256').update(text).digest('hex');
const canonical=node=>{
 if(Array.isArray(node))return node.map(canonical);
 if(!node||typeof node!=='object')return node;
 return Object.fromEntries(Object.entries(node).filter(([k])=>!['loc','start','end','extra','leadingComments','trailingComments','innerComments'].includes(k)).map(([k,v])=>[k,canonical(v)]));
};
function assertions(source){
 const ast=parse(source,{sourceType:'module',plugins:['importAttributes']}),list=[];
 const visit=node=>{if(!node||typeof node!=='object')return;if(node.type==='CallExpression'&&(node.callee.type==='Identifier'&&node.callee.name==='assert'||node.callee.type==='MemberExpression'&&node.callee.object?.name==='assert'))list.push({line:node.loc.start.line,expression:source.slice(node.start,node.end),identity:sha(JSON.stringify(canonical(node)))});for(const [key,value]of Object.entries(node))if(!['loc','extra','comments'].includes(key)){if(Array.isArray(value))value.forEach(visit);else if(value&&typeof value==='object')visit(value);}};
 visit(ast);return list;
}
const baseline='296093ebecaf79177a7cbb159d6f359b483140b1';
const consolidation='1479ced7a48c82c8659cac77f070ef4403b19318';
const at=(revision,path)=>execFileSync('git',['show',revision+':'+path],{cwd:projectRoot,encoding:'utf8'});
const pkg=JSON.parse(at(baseline,'game/package.json'));
const manifest=at(consolidation,'ops/test-manifest.mjs');
const {testFiles}=await import('data:text/javascript;base64,'+Buffer.from(manifest).toString('base64'));
const originalFiles=[...testFiles.map(t=>t.file),'game/tests/sites-worker.test.mjs'];
const rows=[];const moves=[];
for(const file of originalFiles){
 const before=assertions(at(baseline,file)),after=assertions(at(consolidation,file)),available=new Map();for(const a of after){const n=available.get(a.identity)||0;available.set(a.identity,n+1);}
 const missing=[];
 for(const a of before){const n=available.get(a.identity)||0;if(n)available.set(a.identity,n-1);else missing.push(a);}
 if(missing.length)moves.push({file,assertions:missing});
 rows.push({original:file,owner:file,domain:testFiles.find(t=>t.file===file)?.domain||'hosting',originalStaticAssertionSites:before.length,currentStaticAssertionSites:after.length,unchangedAssertionSites:before.length-missing.length,originalAssertionDigest:sha(JSON.stringify(before.map(a=>a.identity))),mapping:missing.length?'explicit-moves-below':'same AST assertions; original runtime parameter loops retained'});
}
const replacements={
 'game/tests/aircraft-livery.test.mjs':'ops/check-aircraft-liveries.mjs -> ops/lib/aircraft-atlas-validation.mjs. All six exact published-byte/format assertions are executed for every catalog/version by preflight; runtime bindings/sizing stay in this file. New defect-injection tests cover each pure validation failure.',
 'game/tests/journey.test.mjs':'Same initial rejection and pose assertions now use initialFlight, keeping s for the independent cloned, actually integrated arrival state. Every original predicate is retained with this variable rename.',
 'game/tests/sites-worker.test.mjs':'Three existence checks are now the same three paths iterated under an explicit artifact root. They run for both independent base outputs; HTTP checks additionally validate HTML/entry resource mount prefixes.',
};
for(const move of moves){if(!replacements[move.file])throw Error('Unmapped assertion changes in '+move.file);move.destination=replacements[move.file];}
const common=pkg.scripts['test:flight'].split(' && ').slice(0,-1);
const report={version:1,baseline,policy:'No original airport/model/historical parameter matrix removed. AST assertion-site counts do not count runtime loop expansion; the full release executes all original files.',commandConsolidations:common.map(command=>({original:command,originalReleaseOccurrences:1+(pkg.scripts.build.split(' && ').includes(command)?1:0),newOwner:command.includes('asset-store')?'assets':command.split(' ')[1].replace('../',''),assertions:'Unchanged semantic script assertions; execution duplicates are removed by task ID. NYC metadata remains generation, not a read-only check.'})),fileAssertions:rows,explicitAssertionMoves:moves,distinctChecksRetained:[{owners:['ops/check-pilot-voices.mjs','game/tests/pilot-voices.test.mjs'],why:'Pack text/role/provider/duration/content identity differs from runtime language switching, voice selection, retries, black-hold dialogue, live playback and whole-departure casting.'},{owners:['ops/check-qf32.mjs','game/tests/qf32.test.mjs'],why:'Original media source/cast identity differs from flight decision, seed, damage, checkpoint and integrated outcome coverage.'},{owners:['ops/check-aircraft-liveries.mjs','game/tests/aircraft-livery.test.mjs','game/tests/aircraft-foundation.test.mjs'],why:'Published bytes, authored geometry/UV, runtime renderer bindings/disposal and numerical trajectories have independent predicates.'},{owners:['game/tests/airline-aircraft.test.mjs','game/tests/world-airports.test.mjs','game/tests/continuous-flight.test.mjs'],why:'Model mass/system/identity matrix, airport/route matrix and uninterrupted spherical navigation are different paths and remain complete.'}],scenarioReuse:[{owner:'game/tests/pilot-voices.test.mjs',preserved:'Five independently integrated complete-cast departure prefixes; all20 presentation pairs, retry/go-around/language/playback checks.',reuse:'Only identical cast options share a worker-local frozen eligible-cruise prefix.'},{owner:'game/tests/airline.test.mjs',preserved:'Both complete city flights and every skip/precondition/failure/preview assertion.',reuse:'Capture eligible-cruise during the complete flight and clone it for three later skip-only cases.'},{owner:'game/tests/continuous-flight.test.mjs',preserved:'All three uninterrupted routes and their genuine gates, physical distances and parking; blocked-arrival/holding remains independently flown.',reuse:'Capture terminal-ready and 50-km enroute prefixes during actual complete integration; later transition-only tests clone them.'},{owner:'game/tests/journey.test.mjs',preserved:'All ten actual manual-arrival taxi routes, initial rejected skips, failures/retry/scoring and monitor boundaries.',reuse:'Clone the physically obtained first-arrival prefix for subsequent runway-exit skip and isolated speed-monitor checks.'}],newContractTests:['game/tests/asset-store.test.mjs','game/tests/integrated-fixtures.test.mjs','ops/tests/test-orchestration.test.mjs'],failureInjection:['same-length asset edit with restored mtime','missing/truncated/replaced file','cache-object corruption','leaf and parent symlink redirect','failed validation followed by repair','source/env/output mutation','each consolidated atlas predicate','unknown/unregistered/deleted/renamed dependency','task cycle and failure propagation','real child assertion failure and per-file global isolation']};
const output=await evidenceDirectory('audit-test-coverage');
await writeFile(output+'/coverage-map.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({files:rows.length,assertions:rows.reduce((n,r)=>n+r.originalStaticAssertionSites,0),moves:moves.map(m=>({file:m.file,count:m.assertions.length}))}));
