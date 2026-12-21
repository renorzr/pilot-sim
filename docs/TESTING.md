# Test layers and release checks

Use Node 24 (the release CI runtime), install with `npm --prefix game ci`, and
prepare the anonymous pinned byte cache with `npm --prefix game run assets:pull`.
No publishing, speech-generation or OSS credentials are needed for local checks.
The source of truth is `ops/test-manifest.mjs`; package scripts and CI call
`ops/run-checks.mjs`. Only explicit local impact resumes can reuse completed test files.

## Ticket development and retries

Follow the selected scope. Skip regressions for NONE. For MINIMAL run a direct
smoke or syntax check. For TARGETED, compare with the previous delivery commit
on revisions (or local main for new work). Use the commands below from the
repository root. npm resolves report paths from `game/`.

```sh
npm --prefix game run test:impact -- --base main --list
npm --prefix game run test:impact -- --base main
npm --prefix game run test:impact -- --files game/tests/urls.test.mjs,game/tests/frame-loop.test.mjs --report-dir ../qa/runs/ui-1
npm --prefix game run test:impact -- --files game/tests/urls.test.mjs,game/tests/frame-loop.test.mjs --resume-from ../qa/runs/ui-1
npm --prefix game run test:impact -- --files game/tests/world-airports.test.mjs --match 'lax-jfk:'
```

`--files` is an explicit selection of registered files, independent of Git.
Use `--match` on one file for a literal test-name fragment, for example a route
or individual taxi case. No matching pass fails the command. A filtered run
only covers those cases. Browser flights are separate. Resume the same live
browser target when the driver supports it and inputs still match. For a landing
fix, start with the landing lesson. Run complete gate-to-gate journeys only
when affected or explicitly required. Preserve mandatory physical taxi checks.

The impact selector handles registered tests, test tooling, URL and replay
modules, airport-specific suites when registered, and gallery link audits.
Documentation alone schedules no automated tests. Other sources use transitive
selection. Unknown inputs, inventory drift or more than 12 files stop selection
instead of starting a full suite. Inspect the diff and name the needed files or
domain. Run hosting checks separately when necessary. The conservative
`test:changed` and release checks retain their original coverage.

On interruption, repeat the impact command with the printed checkpoint directory
as `--resume-from`. Only finished passing files under the same selection, filter,
source contents, lockfiles, Node runtime, worker count and test environment can
be reused. Use a new report directory. Failed or unfinished files run again.
Prerequisites run afresh. If the key changes, inspect the changes and start a
new focused run. Use only your own local checkpoints. `report.json` separates
reused and executed files. These are development records, never release proof.

## Entry points

Run from the repository root:

```sh
npm --prefix game run test:quick
npm --prefix game run test:domain -- --domain comms
npm --prefix game run test:changed -- --base main
npm --prefix game run test:full
npm --prefix game run release:check -- --offline --pages-base /pilot-sim/
```

| Entry | Coverage |
| --- | --- |
| `test:quick` | Lock/route structure, asset corruption and isolation contracts, selector/graph contracts, core URL/frame/time state changes. No large-asset setup. |
| `test:domain -- --domain NAME` | All registered files in `flight`, `comms`, `aircraft`, `scenery`, `history`, `presentation`, `tooling` or `hosting`; required checks and generation are dependencies. Tooling needs no full assets. |
| `test:changed -- --base REF` | Conservative transitive import selection; explicit REF includes committed and uncommitted changes. Without REF use merge-base with `origin/main`. |
| `test:full` | Every registered test, Python/tooling, both builds and hosting checks (offline asset preparation). |
| `release:check` | Complete flight matrix, orchestration/tooling, Python checks, all generators/checks, root OSS and Pages builds, adapter tests and HTTP artifact checks. |
| `test:flight` | Compatible original complete flight matrix and its preflight dependencies. |
| `build` | Independent offline preflight, generators, full asset validation, Vite and Sites packaging into `game/dist`. |
| `test:sites` | Independent build followed by adapter and HTTP artifact checks. A previous dist is never treated as proof of a fresh build. |
| `test:af447` | AF447 files with the historical prerequisites. |

`--list` prints the selected files and dependency-expanded task graph. It performs
no tests. `--concurrency 1..4` requests file workers; the default is **2**, capped at half the available CPUs (minimum one), with a
fixed, reviewed priority for long route matrices. Node runs **every file in an
independent process**. Global Audio, document and contact-index replacements are
never shared between files. Test cases inside an existing file keep their usual
execution order and cleanup.

Hosting files are dependency-gated after their build. An unknown-change fallback
uses the same complete plan as `test:full`, including both hosting bases; a changed
registered hosting test cannot disappear into the flight-only compatibility entry.

Quick/domain checks are daily feedback, not release certification. Releases
always use the complete inventory; selection cannot trim the release gate.

## Selection and fallback

The selector includes both sides of renames, additions, deletions and untracked
files, with NUL-delimited Git paths. Literal relative imports are followed
transitively. Source is parsed as JavaScript/JSX; a syntax error or unresolved computed import
forces full selection. Bare imports must be Node builtins or declared packages;
unknown aliases also force full selection. Cyclic import graphs are traversed without dropping edges.
Changes to shared physical state, simulation, navigation, mission, contact,
terrain, airport/aircraft registry sources expand to the **entire** matrix.
Unknown paths, unreadable/deleted dependencies, invalid bases, inability to
resolve the merge-base, and changes with no registered dependent test all fall
back to full. This includes documentation/configuration changes unless explicitly
registered in a future reviewed dependency rule.

Every invocation recursively compares actual `.test`/`.spec` files (JavaScript,
CommonJS, ESM and TypeScript extensions) with the inventory. A new
unregistered test forces full selection **including the discovered test**, then
fails inventory validation so CI cannot silently omit it. Missing registered
tests and cyclic/unknown task dependencies fail too. Register tests before
committing them; do not weaken fallback rules to make a new test disappear.

## What is reused, and when it expires

Task IDs, domains, inputs, dependencies, generated outputs and assertion-owner
references are declared in the manifest. Topological expansion executes each
ID once in a graph. Generation runs before checks that consume generated data.
The run-local context fingerprints scripts, source/dependency data, lock/config,
runtime versions/flags/platform, relevant environment, source file identity and
content, and dependency outputs. It re-evaluates inputs on another graph call.
Changed source/config/environment or output identities invalidate matching
results; failures are never memoized. Unannounced source mutation during a graph
fails the run. There is no disk-based passing-check receipt and no skip-validation
environment flag joining independent npm commands.

The separate asset context verifies every logical file against its lock record.
Byte reuse is restricted to the **same resolved physical object**, expected hash
and size, after checking device/inode, nanosecond mtime/ctime, the logical link's
identity and current realpath. It also checks identity after reading/using a
result. Different local files with the same claimed hash are read independently.
A missing path, changed target, truncation, replacement or same-length rewrite
with restored mtime cannot inherit an earlier pass. Cache corruption fails; a
fresh invocation reads the bytes again. Downloaded/copied objects are verified
before atomic publication; intentional detached edits remain protected.

Within a release, asset preparation and lock-byte validation share this context.
Metadata guards before building and at exit detect mutation by child tools;
unchanged bytes are not hashed again. The report distinguishes logical path
checks, hash executions, bytes hashed and identity hits. Logical guards are
necessary even when content identities are shared. A full worktree pull and
the asset stage of checks write a checksummed identity receipt for a later
pull or local deployment. Ordinary checks and releases still start with fresh
byte validation. The receipt never skips a test or certifies a build.

`preparePublic` prunes complete pinned pack directories **before traversing**
when packs are excluded. It still traverses/copies the entire pack when local
bundling is requested (`VITE_ASSET_ORIGIN=''`). It makes no cross-build staging
assumption, and base-specific builds retain separate output directories.

## Coverage and scene preparation

`docs/testing/coverage-map.json` maps original commands/assertions to owners and
records the consolidation audit. The 17 repeated preflight commands have one
release-graph owner each. Published atlas length/SHA/magic/dimensions/mips now
belong to the pure atlas validator called by the CLI for **all** model/version
atlases; runtime URL binding, renderer sizing, geometry/UV and disposal checks
remain in tests. Fault injection covers each validator failure and CLI exit.
Other resource/semantic checks are retained: voice actor/role, language, script,
duration, provider, model structure, historical data and complete route outcomes
are distinct assertions, even where they read the same payload.

`game/tests/helpers/integrated-fixtures.mjs` holds only this worker's current-run
plain flight data. States are obtained from `advanceFlight` and real pilot
controls, checked at their actual stage predicate, cloned and deeply frozen.
Consumers always receive a fresh structured clone. Keys include mission, model,
runway/options, weather, seed/fault policy, step size, driver version and radio
cast/language settings. No poses or gate evidence are manufactured and no old
snapshot is loaded from disk. Unsupported mutable containers are rejected.

Reuse is deliberately limited to identical prefixes:

- Each of the five pilot casts still flies physically with its own identity from
  the beginning; the pure 20-pair black-hold permutation reuses an identical
  already-integrated cast prefix. Radio identity replacement remains limited to
  that original presentation-only permutation test.
- Required complete airline/journey/continuous routes capture immutable cruise,
  first-arrival or 50-km enroute prefixes. Later skip/monitor/presentation cases
  clone those states. If run alone or in another order, a case prepares its own
  prefix through real integration.
- All multi-airport/multi-model takeoff, landing, manual taxi, continuous-route
  and historical boundary/seed matrices remain full release gates. Distinct
  QF32/Sichuan seeds, failures, masks and control strategies are not merged.
- GLTF/Three.js and global Audio substitutes stay independently created and
  disposed. Existing file-level immutable input parsing is retained.

Set `PILOT_TEST_TRACE=1` to print successful flight diagnostics. Failures always
retain the strategy/seed/options, state and trace where the case provides them.
Quiet reporting does not suppress durations or failed assertions.

## Artifacts, measurements and reproduction

Each invocation writes `qa/runs/<runId>/report.json`, stage logs,
peak child RSS, `tests-cases.json` (all cases and whole-file durations including
startup/preparation), and worker-specific scene preparation/hit counts. Override
with `--report-dir ../qa/runs/NAME` when using npm in `game`. Choose a fresh name
for each run. Use `--resume-from` to read the prior checkpoint into a new run. Inputs and
credentials are not dumped into reports.

The release outputs are `game/dist/oss/` and `game/dist/pages/`, each with
`client`, `server` and `.openai` packaging. Both are checked through a temporary
loopback HTTP host at their actual mount prefix; no acceptance service or
Workbench deployment configuration is changed. CI uploads the OSS artifact
before the independent publishing job and uploads only the Pages client for
Pages. The two builds cannot overwrite each other's verified output.

For a benchmark, make dedicated Git checkouts under `.cache/qa-benchmark-snapshots/` and install
from their own lockfiles. Never use a live `public/` tree. The benchmark refuses
the current source root and checks existing locked bytes before resetting its
own materialized paths and cache. Output goes to the printed batch path.

```sh
node ops/benchmark-checks.mjs --legacy --root .cache/qa-benchmark-snapshots/baseline-source --repeats 3
node ops/benchmark-checks.mjs --root .cache/qa-benchmark-snapshots/after-source --repeats 3
node ops/report-test-timings.mjs qa/runs/<beforeId>/benchmark/report.json qa/runs/<afterId>/benchmark/report.json docs/testing/performance-comparison.json
```

Use `--resume-from <runId> --start-repeat N` to continue a report in a fresh batch.
The benchmark snapshot contains its own check reports, while timing summaries
and the benchmark asset cache belong to the invoking checkout's batch.

Cold means empty benchmark byte cache and absent materialized pack paths. Warm
means those bytes/paths exist, with a **new process and validation context**.
Network/bootstrap is its own phase; kernel page caches are not forcibly dropped.
The comparison records the actual CPU allocation, shared-resource conditions,
Node runtime, concurrency, phase/case/file medians, maximum RSS, execution/hash
counts and all raw log locations. Do not claim a duration reduction by removing
necessary coverage, reusing a previous run's passing mark or excluding failed
trials without documenting why.

## Measured acceptance results (2026-12-11)

The frozen baseline is `296093e`. All 914 original tracked blobs were verified;
863 current runtime/workflow/public files match the frozen optimized snapshot byte
for byte. This machine has an E5-2686 v4, two cores/four SMT threads and 15.6 GiB
RAM, running Node 24.19.0. Trials alternate serially over CPU affinity `0-3`,
with two independent test-file workers. There are three successful cold and three
successful warm complete releases **per version**. Cache reset/protection is
benchmark setup outside the pipeline interval; download/materialization, every
check, test, generator and both builds are inside the measured release. Kernel
page caches and CPU frequency are uncontrolled.

Selected stage medians, seconds (the full per-command/generator table is in the
[comparison JSON](testing/performance-comparison.json)):

| Stage | Cold before | Cold after | Warm before | Warm after |
| --- | ---: | ---: | ---: | ---: |
| All asset preparation/validation gates | 189.6 | 175.8 | 36.1 | 23.5 |
| 15 common semantic checks | 23.8 | 12.0 | 23.6 | 12.0 |
| Complete original flight files | 889.3 | 792.8 | 886.6 | 788.3 |
| OSS bundle and adapter | 24.5 | 23.5 | 24.1 | 23.4 |
| Pages bundle (+ new adapter check) | 24.9 | 24.3 | 24.2 | 23.3 |
| Complete release elapsed | 1184.0 | 1069.4 | 1026.7 | 911.9 |

Complete release time falls **9.7% cold / 11.2% warm**. Quick checks take 6.65/6.83 s and the
communications domain 35.67/37.03 s (cold/warm). These daily scopes have their documented
coverage; the complete release keeps all original airport/model/history loops
and adds inventory, selector, isolation, corruption, tooling and HTTP checks.
Stage aggregates above sum individual medians and therefore do not sum exactly
to the median release total.

Resource-store SHA executions fall from 54,602 to 13,536 in warm runs; cold runs
add 13,512 verified transport streams, for 27,048 total. This counts resource
store verification, separately from retained semantic file checks. Warm bytes
hashed fall from 6,716,971,360 to 1,715,177,132. All 14,066 logical paths remain
guarded; each optimized release records exactly one execution per task ID.
Each run captures ten scene prefixes and records ten clone hits across voice,
airline, continuous and journey workers; five prefixes are factory integrations,
and five are captured from required full flights. Capture preparation has no
extra factory duration because its real integration is already inside the full
route case. All five original voice identities and all 20 presentation pairs
remain asserted.

The gain combines removal of duplicate preparation with better long-file
scheduling. Journey file medians fall from 85.6 to 69.6 s cold (84.4 to 70.1 s
warm). Some necessary files get slower under the changed overlap: the longest
file, `world-airports.test.mjs`, goes from 251.9 to 275.8 s cold (251.6 to 274.4 s
warm); its matrix is retained. The longest individual case remains QF32’s
historical/three-random-group integrated completion: 27.78 to 30.10 s cold and
28.41 to 29.46 s warm. The JSON lists the 20 slowest files/cases on each side.

Total user+system CPU remains approximately level: 2,074.45 to 2,077.22 CPU-s
cold and 2,015.53 to 2,008.73 CPU-s warm, including children and all added guards.
Peak sampled process-tree RSS increases from 3.74 to 4.32 GiB cold and 3.63 to
4.47 GiB warm; shared mappings may be counted multiple times. Maximum individual
child RSS remains around 2.8–2.9 GiB. Two file workers bound concurrency; elapsed
time improves with this explicitly measured memory tradeoff.

One additional **legacy** cold attempt failed after 19.87 s during download with
Node 24’s bundled Undici `Parser.finish: assert(!this.paused)`, before tests.
Its raw failed trial is retained and excluded from completed-release medians;
unchanged baseline cold repeat 4 supplies the third successful sample. Thus
legacy cold downloads are 3/4 successful attempts, optimized cold 3/3. The exact
socket/server trigger is unknown. The optimized downloader uses native HTTP(S)
streams, retaining SHA/size/atomic publication checks; connection-close, redirect,
backpressure and interruption contracts also pass. Earlier prototype, environment
and split-affinity experiments are preserved as diagnostics, with explicit
exclusions in the evidence manifest.

[Coverage/consolidation mapping](testing/coverage-map.json) accounts for all 5,170
original static assertion sites; six atlas predicates move to the shared CLI
validator, two journey expressions only rename state variables, and every other
original assertion remains. Runtime parameter loops remain full gates. The 33
contracts pass, as do the exact-nanosecond mtime/ctime defect-injection probe and
the real late-scene cases run alone under concurrency 1 and 2.

Raw stage/case/file logs, RSS samples, scene metrics, failed diagnostics, source
provenance and measurement coordinators are attached as
[timing-evidence.tar.gz](testing/timing-evidence.tar.gz), with SHA-256 and exclusions
in [evidence-manifest.json](testing/evidence-manifest.json). Extract at the repo
root to recover the ignored `qa/testing/` evidence paths.

Final compatibility checks ran independently in the current workspace (fresh
validation contexts): `test:flight` **813.20 s**, `build` **88.14 s**, and
`test:sites` **87.58 s**, all passing. The repeated complete gates additionally
validate both `/` and `/pilot-sim/` artifacts. Final generated outputs still
match the frozen runtime bytes. Latest remote default `main` (`a956d46`) and local
`main` are ancestors of this ticket HEAD; no integration merge was needed.
