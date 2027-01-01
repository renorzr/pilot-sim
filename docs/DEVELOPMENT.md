# Development

## Setup and build

Use Node.js 22.12+ and npm. From the repository root:

```bash
npm --prefix game ci
npm --prefix game run assets:pull
npm --prefix game run dev -- --host 127.0.0.1 --port 5173
```

Large city, map and radio payloads are pinned in `ops/assets/store-lock.json`
and stored in the dedicated `pilot-sim-assets` OSS bucket. `assets:pull` downloads
anonymous HTTPS objects, verifies every SHA-256 and materializes local asset paths
from `~/.cache/pilot-sim/assets` in the main checkout or `.cache/local-deploy/`
in a linked worktree (override with `PILOT_ASSET_CACHE` for isolated tests). Later tests
and builds work offline. The local `public/` directory retains versioned source
assets and materialized caches; the Workbench-managed preview serves an independent
publication directory, not this primary checkout. `game/public/assets` supports local
Vite development; a production build stages only small source media into
`game/.asset-public/`, excluding all historical bundles and cloud payloads.
See [OSS resources](ASSET-STORAGE.md) for selected-city downloads, authoring,
version upload, rollback and archive retention.
```bash
npm --prefix game run test:flight
npm --prefix game run build
npm --prefix game run test:sites
```

Deploy `game/dist/client/` as a static site. The additional
`game/dist/server/index.js` and `game/dist/.openai/hosting.json` support the
optional hosting adapter; plain static hosting does not need them.

Generated bundles and `public/index.html` are intentionally untracked. The
Workbench-managed live server retains the current and previous release's required
bundles so already-open browser sessions can continue to work within that window;
compiled bundles are not needed in a source checkout.

See [test layers, selection, resource validity and timing reports](TESTING.md) for
quick/domain/changed/full entry points and the unified release gate.

## Architecture

- `flight.js` orchestrates fixed 100 Hz simulation ticks and public controls.
- `sim/` separates air data, forces, actuators, engine availability, weather and
  guidance. AP and FD use attitude demands, not position or velocity assignment.
- `aircraft/` owns immutable versioned definitions, system/cockpit adapters,
  resource identities and declarative visual rigs. See
  [Aircraft foundation](AIRCRAFT-FOUNDATION.md) for model authoring and extension.
- `missions/` owns deterministic faults, continuous circuit/return geometry,
  actual touchdown preparation and whole-lesson completion.
- `terrain/` shares the rendered mesh with swept collision and terrain alerts.
- `comms/` separates event priority and timing from playback and radio effects.
- `i18n/` translates presentation text before JSX/canvas rendering. Simulation
  strings, failure state and stored achievement identities stay canonical.

See [PHYSICS.md](../PHYSICS.md) for equations, conventions and model boundaries.

## Clouds and visibility

Ordinary worlds use one camera quad and a 256 × 256 two-channel noise texture
with mipmaps. The texture data is generated once. Each world owns its GPU
texture, geometry and material and releases them on disposal. The sky photograph
continues to light reflective materials. Historical event worlds retain their
own atmosphere, including the Michoud and Atlantic storm effects.

`views/dynamic-clouds.js` samples the camera in metres above sea level. It uses
the continuous navigation anchor when available, the runway projection otherwise,
and a fixed origin in coastal training. Longitude wraps over an integer number
of periods. The base follows the bilinear global relief independently of arriving
display tiles. Ordinary clear-weather reference values are 2,040–5,960 ft above
that surface and 1,520–4,280 ft thick. Wet weather and explicit low ceilings
can lower the bank. The renderer never writes to the weather or visual-reference
state. The coordinate, seed, wind and clock come from the sampled flight. The
optional recorded time plan lets long routes finish their sky transition before
changing airport frames.

Within the vertical cloud envelope, two bilinear reads of the shared noise
texture locate the eye in the wind-driven bank and its rotated wisps. The
coverage-adjusted density drives scene fog, fog colour and the sky veil in
both detail tiers. Gaps retain the mission's atmospheric range. To compare
live and replay frames, check the camera position and simulation time along
with `inside`, `fogDensity` and `fogColor` in `window.__flightSim.stats().clouds`.

The help panel's cloud detail limit persists locally. Medium permits three
near-field density samples. Low retains both distant layers and crossing fog.
A two-second window of foreground draws selects low below 30 FPS after at least
three seconds and allows recovery above 48 FPS after at least twelve seconds.
The detail weight changes over 600 ms. Pauses, hidden tabs, skipped draws and
airport preparation interrupt sampling. Cloud positions use simulation time
only. Fully opaque cover can suppress individual global terrain meshes whose
highest point is below the deck, with 100 m clearance. Drawing resumes at least
1,500 m above the cloud top with extra lead during descent. Loading, terrain
queries, collision and navigation continue throughout.

For hardware comparisons pin the browser, integrated GPU, power profile,
viewport, DPR, quality limit, flight options and recorded camera path. Use
identical warm-up and windows for climb, cruise and descent on both revisions.
Compare rendered FPS, median and P95 frame intervals, long frames during
crossings, browser process-tree peak memory and the system GPU memory counters.
Log the selected weight via `window.__flightSim.stats().clouds.detail` alongside
the frame count in `window.__flightSim.frameStats()`. Three.js object counts
and software rendering timings cannot establish GPU memory or performance limits.

## Airline map selection

`AirlineSelect.jsx` combines city-to-city flights and airport practice on one
map. Airport picks alternate between origin and destination, starting with origin.
Two map picks form a route without separate confirmation; endpoint fields can
explicitly select which end to replace. A multi-airport dropdown preserves the
current slot until a concrete airport is selected. Practice opens its
briefing directly. The selected route, focused airport and explicitly chosen map
bounds survive a practice visit through the local planner UI preference; flight
recordings remain in memory only.

Airports keep their concrete IDs for missions, routes and records. Registry
`cityId` groups airports into one city marker, with optional `cityLocation` for
the marker position. A single airport resolves immediately; a city containing
several airports opens a keyboard-accessible dropdown and requires an explicit
choice. Adding a second airport requires its own scenery and missions as usual;
there are no placeholder airports in the shipped registry. City and endpoint
selection never automatically zoom or recenter the map.

## Browser checks

The browser helpers use Chromium's DevTools Protocol on localhost port 19333
and the global WebSocket implementation supplied by Node.js 22+. Start the
application, then launch a separate Chrome/Chromium profile, for example:

```bash
chromium --remote-debugging-port=19333 \
  --user-data-dir=/tmp/pilot-sim-browser about:blank
```

Run checks sequentially from the repository root. Bringing another tab to the
front can pause a running flight. Helpers print the batch path under
`qa/runs/` and use real keyboard/pointer inputs for flight checks.

For night-view captures on ANGLE Vulkan with Mesa llvmpipe, check consecutive
frames at the same camera position. If only the terrain survives and even the
sky and aircraft disappear, check depth preservation across a pixel readback.
Draw a far triangle, read a pixel and draw a nearer triangle with depth testing
enabled. The nearer triangle must win. On affected software renderers launch
the test browser with `--disable-angle-features=supportsDynamicRendering` and
repeat the check. This selects Vulkan render passes while retaining WebGL 2
and MSAA. Use the same browser settings for both versions in a comparison.

```bash
node ops/check-bilingual.mjs http://127.0.0.1:5173/
node ops/check-airline-map.mjs http://127.0.0.1:5173/
node ops/check-airline-city-picker.mjs http://127.0.0.1:5173/
node ops/check-original-engine.mjs http://127.0.0.1:5173/
node ops/check-aircraft-sounds.mjs http://127.0.0.1:5173/
node ops/check-arrival-motion.mjs http://127.0.0.1:5173/ menu
node ops/check-arrival-motion.mjs http://127.0.0.1:5173/ landing
node ops/check-stall-recovery.mjs http://127.0.0.1:5173/ stall
node ops/check-touch-and-go.mjs http://127.0.0.1:5173/
```

Some legacy helpers assume Chinese UI or earlier prepared approach entries.
The former `check-engine-tone.mjs` checks an archived, rejected sound mix;
its louder-than-original assertions do not apply to the current sound.
Historical audio references live in `ops/fixtures/`, and required test data in
`game/tests/fixtures/`. No local backup archive or previous QA output is needed
for the default tests or original-engine comparison.

### 航线向导选机场验收

用独立浏览器配置从首页进入「航线执飞」。上面的城市选择脚本默认串行检查三种画幅，网址后可加
`portrait`、`landscape` 或 `desktop` 单独复测。手工检查时用浏览器模拟 390×844 和 568×300
触控，再用桌面鼠标操作。

1. 点地图上的洛杉矶，应直接选中 LAX。点纽约，展开后航线应保持不变。点第二项 LGA，确认
   LAX → LGA、两个地图标记和航班号。列表应收起，下一次选择应指向始发端。
2. 点「查看世界」后点上海。点列表标题，列表应保持展开。点第二项 PVG，应只修改始发。
   在搜索框输入「上海」，选 SHA。确认 PVG → SHA 和两个独立标记。
3. 打开始发下拉，向上滑或滚轮滚动。滚动不应改选。点 SHA，确认两端交换为 SHA → PVG。
   再打开到达下拉，滚动后点 SHA，应交换回 PVG → SHA。每次点选只收起一次，底栏不遮挡可选行。
4. 用到达下拉搜索纽约，选 JFK。选 A320，指定两端跑道。退回航线再前进，核对代码和跑道。
   进入简报，确认 PVG / ZSPD 与 JFK / KJFK 及指定跑道。点「返回修改」，回到第一步将到达
   改为 LGA。浦东跑道应保留，着陆跑道应重置为随机，可选项属于 LGA。新简报应显示 LGA / KLGA。
5. 桌面再用方向键和 Enter 选第二项。Escape 应收起列表并回到搜索框，点击列表外也应收起且不改选。

## Localization and recorded radio

The EN/ZH choice is stored in `pilot-sim.language`. Add interface translations
to `game/src/i18n/en.json`; radio text lives in `script.json` and
`script.en.json`. Keep both radio scripts aligned by event, role and line count.

An active transmission replays when language changes. Its event timer uses the
selected language's measured duration so it can finish before the next line.
Pending events, emergency priority and one-shot history are retained.

Existing clips are included, so generation is optional. To regenerate them,
install FFmpeg/ffprobe and the Python requirements:

The five-speaker Chinese pilot/controller cast uses
`node ops/qa/run.mjs run -- python3 ops/generate-radio-cast.py`. Fish generators default to the local plaintext
`.secrets/fish-audio.key` file (one key, optional trailing newline), resolved
relative to the repository by `ops/fish_credentials.py`. The directory is Git-ignored
and stays outside `public/`; use mode 700 for the directory and 600 for the file.
Read it locally when Fish access is needed; never print or copy it into logs,
tracked files or browser assets. Explicit `--fish-stdin` remains available for
stdin input and takes precedence over the file. New Fish requests use the free tier; approved files and cached takes
are reused. It stages the complete manifest and audio under the batch's `radio-cast/`. Generate the dry variants with
`node ops/qa/run.mjs run -- python3 ops/generate-pilot-clean.py` using the
same credential convention. The script reads the pinned cast originals and
writes the dry pilot variants and `radio-climb/english-pilot-clean.json`
inside the new batch. Runtime uses those pilot sources in
both views, switching the Web Audio dry/VHF gain paths without reloading media.
ATC stays filtered and selects the saved controller for the active airport.
Publish all content-addressed media before replacing the source manifest and
rebuilding. `ops/check-pilot-voices.mjs` verifies every speaker in both roles
and the canonical production signal sources. Runtime VHF processing lives in
`game/src/comms/radio-effects.js` and `radio-presets.js`.
The older generator below maintains English and legacy radio assets.

```bash
python3 -m venv .venv
.venv/bin/pip install -r ops/requirements-tts.txt
node ops/qa/run.mjs run -- sh -ec '
  .venv/bin/python ops/generate-radio.py --language en --require-neural --staging-dir radio-stage
  .venv/bin/python ops/verify-radio-prefixes.py "$PILOT_QA_RUN_DIR/radio-stage" en
'
```

Omit `--language en` to generate Chinese dialogue/shared callouts. Neural
regeneration contacts an external speech service. Without `--require-neural`,
the generator can fall back to a separately installed espeak-ng.

Review clips and copy the matching `durations[.en].json` and
`voice-version[.en].json` to `game/src/comms/`. Keep corresponding generation
manifests in `ops/.radio-voices[.en].json`. Voice fingerprints must change when
text, speaker, pitch, cadence or signal layout changes, even if clip duration
stays identical. Standard warning clips are shared across languages.

Initial distress/urgency signals use three complete units, followed by the
same pilot voice. Run the verifier in the same batch so it can read cached
signal units from the generator and record its own verification report.

The verifier also requires NumPy (`ops/requirements-tts.txt`).

## OSS and GitHub Pages deployment

The production game is https://yunji.renorzr.top/ on OSS; the Pages address
https://renorzr.github.io/pilot-sim/ is also retained. The workflow in
`.github/workflows/pages.yml` deploys on pushes to `main` or manual dispatch.
It installs dependencies, runs flight tests, builds and checks the root site,
then uploads the tested static output for an independent OSS publishing job.
That job uses encrypted secrets from the `oss-production` environment and
`ops/publish-oss-site.mjs`, verifying public asset hashes before replacing HTML.
It retains a release report and source commit metadata for verification.
See [asset storage](ASSET-STORAGE.md#github-actions-自动更新) for credential rotation
and deployment details.

The same tested sources are then built with the base path reported by
`actions/configure-pages`. Only `game/dist/client/` is uploaded to Pages.
The repository's Pages source remains GitHub Actions.

Runtime images, Three.js textures and radio recordings use
the same base URL. To build locally for a project subpath:

```bash
VITE_BASE_PATH=/pilot-sim/ npm --prefix game run build
```

With no `VITE_BASE_PATH`, local development and ordinary root-hosted builds
use `/`. After forking, enable Pages with GitHub Actions; the workflow reads
the new site's base path rather than requiring a hardcoded account URL.

See [QA maintenance](QA-MAINTENANCE.md) for run directories, authoring inputs
and inspection of legacy evidence.

## Optional local static-service deployment

The registered Workbench preview runs a clean locked install and one
`test:sites` graph through `ops/local-build.mjs`. Only this build opts into
downloads during site checks. Ordinary local checks remain offline. Each
checkout keeps its own `.cache/local-deploy/` with immutable objects and
checksummed, atomically replaced receipts. Losing it costs a cache miss.
The standard worktree pull, test runner and local builder share the object
directory. Workbench can seed missing objects from the previous project
artifact. Only regular files at paths derived from the current pack lock
are eligible. Each seed is independently copied, checked for length and
SHA-256 and renamed into the checkout. Missing or corrupt seeds fall back
to the host cache and normal locked sources. No checkout links to a release.
A container needs no host home mount. Each checkout writes its own files.
Keep the objects while working links point into them. A fresh checkout, a
different checkout path or removal of ignored outputs can reduce reuse.

* Asset validation binds expected SHA-256 to the resolved file, device, inode,
  size and nanosecond modification/change times. Every logical path is still
  checked. Invalid objects must be repaired from verified bytes. Detached edits
  remain protected. Receipt checksums detect corruption within a trusted local
  workspace. They do not authenticate data supplied by another machine.
* A fresh local Sites graph has one topological pass. Only that graph may
  restore file digests and seven generator receipts. A match requires the
  script, transitive imports, declared data and upstream outputs, runtime,
  options, tool inputs and a complete output fingerprint. Changed file
  identities are rehashed with a bounded buffer. Unresolved imports force
  execution. An interrupted generator cannot issue a new receipt. The
  Hong Kong ground task owns the active stands directory. The layout task
  owns the remaining generated Hong Kong files and checks the committed
  recording catalogue. Obsolete generated files are moved outside the site.
  Writers preserve identical files and replace changed links without writing
  through them into immutable objects.
* The public stage enumerates non-pack media and synchronizes additions,
  changes and deletions. Only the local recipe disables Vite's bulk public
  copy. Vite still resolves public URLs. The compiler receipt covers both
  HTML entries, source and generated modules, the configuration and its
  dependencies, Rollup's watched files, installed compiler packages, lock,
  Node, options, expanded Vite values and referenced media. An unknown graph
  prevents reuse. Public files and compiled outputs are checked separately
  against their current inventories. The adapter checks the client entry,
  worker, hosting configuration and adapter script, then verifies both
  output directories. Other builds continue to use Vite's public copy.
* A successful local build saves a checksummed `local-build.json` outside
  the site. Workbench can provide the previous artifact for the same project
  and deployment ID. A matching client tree is restored by independent copy
  and verified against its complete non-pack inventory before media sync.
  Six city and three vegetation/traffic checks use the pack lock, generated
  Hong Kong data, checks, runtime and environment. Traffic and woodland
  checks also fingerprint transitive modules and Three. Unresolved imports
  force execution. The default read-only geometry audit, NYC region, Hong Kong
  data, runway radio and phrase checks additionally fingerprint all of ops,
  game/src, public assets (including locked pack identities), game manifests,
  installed Three and libtess, and resolve transitive imports. Each distinct
  set of data inputs gets its own key. The local npm prefix, global config
  and ignore paths are normalized across checkouts. Other environment values
  remain part of the key. Unexpected imports and missing receipts cause a run.
  The remaining prerequisite checks always run.
* The temporary client tree links every versioned pack file. All locked
  paths are checked after preparation, before compilation and at exit.
  Sites worker tests and loopback checks always run, covering HTML, JS
  imports, CSS URLs, compiled pack versions and HTTP HEAD lengths for
  every locked path.
* Collection verifies each independent frozen file against the checked
  inventory and pack lock before committing `files.json`. The standalone
  recipe prefers reflinks. On a filesystem without reflinks it can use
  kernel copies for identity hits and otherwise hashes while copying.
  It streams each destination back through SHA-256 in either case. Within
  a retry, matching independent files can be kept after verification.
  Frozen file identities are optional hints. Missing or invalid hints never
  bypass destination verification. Never hard-link releases. Publish
  dependencies first, then HTML, the main entry and the deployment marker.
  A retained artifact can be reissued with its own frozen recipe, inventory,
  site and a new marker while the checkout is unavailable.

The managed publisher checks the switched aircraft review page against the
frozen HTML, then verifies the public entry and deployment marker. Omitting
the rollback override enables the registered host's pointer recovery on
failure. Keep the previous artifact available during verification.

`PILOT_STAGE` lines include deployment or QA identifiers when available.
`previousHits` counts distinct frozen objects copied into a new checkout.
`previousBytes` measures their logical size. RSS is the reporting process's
high-water mark in KiB. Available bytes refer to the artifact filesystem.
The lines report elapsed seconds and Linux logical read/write bytes
(`/proc/self/io`, including waited-for children, null if unavailable), with
cache decisions, hashed payload bytes and cloned/copied bytes where applicable.
`PILOT_HASHES` summarizes source and asset validation. Parent totals include
their children. Avoid summing overlapping counters or treating them as device
traffic. The checks report under `qa/runs/` retains generator and check times.

Workbench maps the configured target into an isolated release, checks its local
inventory and marker, and atomically switches the static service on port 18082.
The test recipe disables public HTTPS checks and automatic rollback. A failed
deployment reports the error. An operator can still explicitly publish a retained
historical artifact using its frozen recipe.
Do not invoke legacy publication helpers from the primary checkout for that site.
Source assets under `public/assets/aircraft/` remain versioned; generated application
and review bundles are ignored. Worktree cleanup cannot remove the live release.

### Local deployment benchmark against ec5b833a

One serial run per row on the same ext4 volume, Node 22.24.0, npm 10.9.9,
3 CPUs and a 7 GiB container limit. A is `ec5b833a`. B is the incremental
builder. Each series starts cold with the same 22,790 pre-seeded objects,
24,717 locked paths and npm download cache. It keeps the OS page cache,
clears project receipts, generated Hong Kong directories, staging, installed
dependencies and build output, then runs these scenarios in order.

1. **0** starts from the clean inputs.
2. **1** changes nothing.
3. **2** appends `console.log('incremental-bench');` to `game/src/main.jsx`.
4. **3** keeps that line and adds a 97-byte untracked circle SVG at
   `public/assets/incremental-bench.svg`.

Each measurement includes the QA wrapper, locked install, one Sites graph,
collection and publication through the frozen script into a new isolated
directory. The preceding same-project artifact was available to subsequent
runs. Both series used the same workspace GNU time executable because the
container lacked `/usr/bin/time`. The parent sampled summed process-tree RSS
every 100 ms. Shared pages can appear in more than one process. Logical
read/write GB use the outer Linux I/O counters, including waited-for children.
Queueing, pre-seeding, fixture preparation, comparisons, external verification
and Backend service switching are outside the timer. All measured commands
exited 0. No measured build fetched objects.

The [stage log](testing/local-build-metrics.csv) retains seconds, bytes,
cache decisions, fallback and exit data. Empty fields mean unavailable or
inapplicable. The baseline check report supplies elapsed times where no
per-script I/O counters existed. Do not add nested rows. For example,
`run:` is the child of its generator or check, `collect` is inside `freeze`,
and `vite-fingerprint` is inside `vite`.

| Scenario | A total s | B total s | Saved s | Target s | Above upper bound s | Read GB A → B | Write GB A → B | RSS MiB A → B |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Cold | 242.35 | 226.69 | 15.65 | — | — | 15.84 → 15.65 | 5.53 → 5.48 | 3662 → 3561 |
| Unchanged | 167.74 | 135.19 | 32.55 | 30–60 | 75.19 | 12.14 → 11.18 | 5.19 → 5.11 | 1311 → 884 |
| Code | 202.82 | 159.18 | 43.64 | 60–90 | 69.18 | 12.47 → 11.52 | 5.43 → 5.35 | 3512 → 3667 |
| Media | 235.59 | 126.53 | 109.06 | 90–120 | 6.53 | 13.67 → 11.02 | 5.52 → 5.11 | 3549 → 889 |

Stage times in seconds. Checks covers the 17 always-run prerequisite
scripts. Data covers the nine conditionally reusable checks. Orchestration
includes snapshots and runner overhead. Freeze includes collection. The
raw stage log gives the individual check times.

| Run | Install | Prepare | Verify | Generate | Checks | Data | Orchestration | Pre-build verify | Exit verify | Sites total | Freeze | Publish |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| A0 | 5.43 | 20.49 | 3.27 | 12.20 | 26.96 | 34.07 | 8.21 | 3.26 | 3.22 | 168.54 | 40.41 | 27.76 |
| B0 | 4.90 | 31.67 | 2.37 | 14.58 | 27.23 | 31.48 | 1.62 | 2.14 | 2.23 | 152.45 | 46.62 | 22.53 |
| A1 | 5.64 | 6.70 | 3.16 | 12.84 | 32.20 | 2.18 | 7.77 | 3.30 | 3.15 | 89.64 | 45.39 | 26.87 |
| B1 | 5.87 | 10.85 | 2.35 | 1.24 | 34.02 | 0.86 | 0.56 | 2.11 | 2.22 | 63.83 | 41.92 | 23.38 |
| A2 | 5.59 | 6.86 | 3.13 | 12.45 | 32.11 | 2.17 | 7.44 | 3.24 | 3.15 | 119.42 | 50.89 | 26.73 |
| B2 | 5.95 | 2.80 | 2.41 | 1.20 | 32.59 | 0.86 | 0.51 | 2.08 | 2.12 | 86.57 | 44.57 | 21.88 |
| A3 | 5.12 | 6.72 | 3.15 | 12.59 | 33.13 | 38.80 | 7.18 | 3.44 | 3.26 | 156.72 | 46.70 | 26.85 |
| B3 | 6.28 | 2.81 | 2.72 | 1.18 | 32.45 | 0.84 | 0.51 | 2.08 | 2.12 | 54.29 | 41.44 | 24.32 |

The following stages are included in Sites. Sync is client media sync,
previously part of Vite. Hash counts in decimal MB cover lock verification
and the source fingerprint context. The CSV reports separate copy and
hash byte counts per stage.

| Run | Public s | Vite s | Sync s | Adapter s | Mount s | Worker s | HTTP s | Generator hits / 7 | Data hits / 9 | Vite decision | Lock MB | Source MB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: |
| A0 | 1.62 | 46.09 | — | 0.12 | 1.60 | 0.20 | 6.90 | 0 | 0 | missing | 2294.67 | 375.17 |
| B0 | 0.71 | 29.14 | 0.56 | 0.05 | 1.57 | 0.19 | 6.61 | 0 | 0 | unresolved dependencies | 2256.24 | 484.19 |
| A1 | 1.74 | 7.89 | — | 0.00 | 1.72 | 0.17 | 6.54 | 0 | 9 | hit | 76.86 | 406.50 |
| B1 | 0.17 | 1.72 | 0.00 | 0.01 | 0.64 | 0.19 | 6.57 | 7 | 9 | hit | 0.00 | 236.61 |
| A2 | 2.22 | 37.73 | — | 0.06 | 1.58 | 0.21 | 6.75 | 0 | 9 | inputs changed | 76.86 | 406.50 |
| B2 | 0.20 | 32.08 | 0.99 | 0.13 | 1.47 | 0.18 | 6.61 | 7 | 9 | inputs changed | 0.00 | 236.61 |
| A3 | 1.45 | 38.03 | — | 0.00 | 1.57 | 0.23 | 6.83 | 0 | 0 | inputs changed | 76.86 | 406.50 |
| B3 | 0.18 | 1.31 | 0.00 | 0.02 | 0.72 | 0.19 | 6.79 | 7 | 9 | hit | 0.00 | 75.94 |

B0 finished and produced an identical site, but initially declined to save
a compiler receipt. Two relative watch IDs identified Three's Basis JS and
WASM. After resolving relative IDs from the Vite root, an isolated compile
took 32.43 s, recorded 4,577 external and entry paths including both inputs,
and matched all 25,720 cold inventory entries. B1 used that verified receipt.
B0 above is the measured original cold run, without the new graph receipt.
The diagnostic and replay were timed separately. They are not added to B0.
The replay changed client identities, so B1 rehashed those outputs once.
B0 pack preparation took 31.67 s versus 20.49 s on A0. No OS page-cache
reset was performed. A single observation cannot isolate the cause of that
cold difference.

On B1–B3 all seven generator receipts and all nine data checks hit. Lock
verification hashed zero payload bytes after checking current identities
on every path. A1–A3 hashed 76,863,692 bytes each. The code edit invalidated
Vite and the adapter. Recreating the client for B2 still copied 89,060,815
media bytes, with no public staging writes. The SVG invalidated Vite and
all nine data checks on A3. On B3 each media directory reused 969 files
and copied 97 bytes. Vite and the adapter both hit. B2 peak tree RSS rose
155 MiB against A2. GNU time recorded 2,114 versus 2,088 MiB for the Vite
command. The aggregate samples do not attribute the rest of the increase.
No heap limit, CPU allocation or worker count was increased.

Both versions wrote independent files. This volume returned `ENOTSUP`
for reflinks. The previous artifact is readable, but there is no contract
to share writable inodes or a pre-populated release tree. Each fresh
destination still required roughly 2.456 GB of copies and SHA-256 readback.
B reused all 24,717 source pack identities at collection and all frozen
identities at publication. B also hashes unproven sources during fallback
copies. A retry with a partially intact destination can reuse verified
files, as tested in an isolated fixture. No fresh run claimed those savings.

The three incremental targets remain open. Collection plus publication
alone took 65.30–66.45 s. Always-run checks took another 32.45–34.02 s
and HTTP took 6.57–6.79 s. B1 also spent 10.85 s on pack preparation
versus 2.80–2.81 s on B2 and B3, with zero downloaded or rehashed bytes
in each case. The single observations do not establish the reason for
this timing variation. B2 spent 32.08 s rebuilding Vite. Further savings
on fresh releases would need cheaper independent copies or a managed
immutable storage contract. Retaining shared writable files would break
version isolation.

All four pairs had identical complete inventories by path, size and
SHA-256 (25,720 entries for 0–2 and 25,721 for 3). All eight Sites runs
passed the worker checks and every locked HTTP HEAD length. Markers were
compared against each run's own manifest separately. With the benchmark
checkout and cache unavailable, the B0 frozen recipe reissued all 25,720
files plus a new marker into an isolated target in 52.47 s. Loopback HTTP
verified each B entry, all six directly referenced assets and its marker,
then verified the reissue. The entry SHA-256 prefix changed from
`af0c26ccfc52` (B3) back to `8915eb4265e7` (B0). The live service,
external HTTPS and automatic rollback were outside this experiment.

### Historical local deployment benchmark

Compared with `83476031`, on Node 24.19.0, npm 12.0.2 and ext4. Each row is
one serial run per version, in order. Both versions used the same pre-seeded
20,220 immutable objects for 22,147 pack paths and the same npm download cache.
Cold means no project receipts, staging or build output. The OS page cache was
left alone. Code adds a log statement to `main.jsx`. Media adds an untracked
SVG to `public/assets` on top of that change.

| Scenario | Before (s) | After (s) | Saved (s) | Logical read GB, before → after | Logical write GB, before → after |
| --- | ---: | ---: | ---: | ---: | ---: |
| Cold | 314.17 | 206.94 | 107.2 | 21.56 → 14.23 | 8.78 → 4.90 |
| Unchanged | 302.03 | 163.45 | 138.6 | 21.58 → 11.89 | 8.76 → 4.50 |
| Code | 300.12 | 193.18 | 106.9 | 21.58 → 12.25 | 8.76 → 4.75 |
| Media | 294.12 | 187.75 | 106.4 | 21.58 → 12.38 | 8.76 → 4.88 |

The baseline timed clean install, pull, site checks, collection and isolated
publication with a stable object directory instead of downloading into a new QA
directory. The new run timed the registered build including its QA wrapper,
then isolated publication. Timings exclude fixture setup, network seeding,
Workbench queuing, external verification and service switching. Mean project
time fell from 302.61 to 187.83 seconds (114.78 seconds saved). The historical
9 min 06 s deployment average is outside this comparison.

Selected new stages in seconds (public, Vite, adapter and HTTP are part of Sites):

| Scenario | Install | Prepare packs | Initial verify | Public | Vite | Adapter | HTTP | Sites total | Collect | Publish |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Cold | 5.96 | 26.74 | 3.53 | 1.61 | 33.75 | 0.06 | 5.46 | 147.60 | 28.09 | 25.02 |
| Unchanged | 6.31 | 6.78 | 3.32 | 2.27 | 8.58 | 0.01 | 5.21 | 106.37 | 25.26 | 25.26 |
| Code | 6.14 | 6.65 | 3.35 | 2.18 | 34.88 | 0.06 | 5.27 | 133.40 | 27.89 | 25.47 |
| Media | 6.36 | 6.67 | 3.42 | 1.43 | 34.05 | 0.02 | 5.52 | 128.85 | 26.90 | 25.36 |

On unchanged input all cache stages hit. Vite time includes fingerprinting and
output validation. Code reused public staging and invalidated Vite and the
adapter. Media invalidated staging and Vite, with identical adapter inputs.
Asset validation hashed 1,947,085,061 bytes cold and 76,808,540 on subsequent
runs, including generator rewrites. Both freeze and publish fell back to
ordinary copies (about 2.13 GB each, zero cloned bytes). The media inventories
matched on all 22,826 paths, sizes and digests. The retained baseline also
republished with a new marker after removing its source checkout.

For a separate, unmanaged static host, `ops/publish-game.sh` is a deployment helper:

```bash
bash ops/publish-game.sh
```

It runs flight tests, builds the application, copies assets and replaces
`public/index.html` last. Serve `public/` through
your own HTTP server after publishing, or deploy `game/dist/client/` directly.

For a reviewed staged voice pack, supply the directory containing `radio/`
and matching metadata. An English-only stage also needs copies of the current
Chinese `durations.json` and `voice-version.json` for validation:

```bash
cp game/src/comms/durations.json qa/radio-stage/durations.json
cp game/src/comms/voice-version.json qa/radio-stage/voice-version.json
bash ops/publish-game.sh --radio-stage qa/radio-stage
```

`ops/pilot-sim-http.service` and `ops/flight.caddy` are examples for the existing
demo host. Adjust their absolute paths, account, ports and domain before using
them on another machine. The repository does not provision DNS, certificates,
reverse proxies or a running service automatically.


Changi uses the same mapped-city loader and persistent model templates as
LAX/Xiaoshan. Runtime outputs are included; normal builds verify their hashes
with `ops/check-changi-city-data.mjs` and need no Python or network. Optional
acquisition, cloud screening, extraction and packing are documented in
[Changi city notes](../game/src/airports/data/CHANGI-CITY.md). Browser inspection
uses `ops/check-changi-city-scenes.mjs` (independent render cameras) and
`ops/check-changi-city-game.mjs` (real UI/keyboard/pointer actions, external
requests blocked). Both accept a local base URL and `PILOT_CDP_URL`. Keep
local preview publication separate from any GitHub release.


Xiaoshan appearance revision 2 uses `ops/city_roof_sampling.py` for native RGB
footprint sampling and conservative EAB-only vegetation screening. Optional
`--from-candidates` replays the preserved candidate stage without source downloads.
`ops/check-xiaoshan-appearance.mjs` compares every retained building to the v1
pack, including source rings, frames and physical heights. Keep both versioned
packs so cached old previews stay usable. Independent planar registration can
be inspected with `ops/check-xiaoshan-alignment.py`; visual scene checks include
the `village` and `industry` shots and `PILOT_SCENE_PREFIX` for before/after files.

JFK uses the same loader with NY/NJ OSM footprints and self-hosted NAIP 2022.
Included output hashes are checked by `ops/check-jfk-city-data.mjs` during the
normal offline build. Optional acquisition, source-context extraction, spatially
bucketed roof sampling and packing are documented in
[JFK city notes](../game/src/airports/data/JFK-CITY.md). The optional C sampler
retains the Python algorithm; `ops/check-jfk-roof-sampling.py` compares real
footprints. Source caches belong outside the checkout. Use
`ops/check-jfk-city-scenes.mjs` for independent cameras and
`ops/check-jfk-city-game.mjs` for real UI/keyboard/pointer checks. Both accept
a local URL and `PILOT_CDP_URL`; browser checks block external requests.

Airport loading feedback uses `src/loading-progress.js` to combine concurrent
scene/aircraft work and mapped-city phases. Streamed building bytes, incremental
source indexing and prepared model counts drive the display; weights describe
work rather than estimated time. Progress stays below 100 until accepted-world
readiness. Browser-inflated responses omit the compressed-size denominator.
Disposed loads stop reporting, and source decoding yields between batches.
`tests/loading-progress.test.mjs` covers source-format equivalence, streaming,
cancellation, model preparation and readiness gating. With a local browser CDP,
`ops/check-airport-loading.mjs` checks throttled downloads, both languages,
switching away from an active load and an intentionally blocked transfer.
The recorded browser run captured 597 JFK loading samples with every phase
present, no progress regression, no flight-time advancement and no premature
Start activation. Switching to Kansai reset progress and a blocked Changi
transfer displayed the translated failure state. Evidence is saved in
`qa/airport-loading-browser.json` and `qa/airport-loading-*.png`.

Processed mapped-city data now persists in the browser's origin-scoped
`pilot-sim-city-cache` IndexedDB database. `city-persistent-cache.js` stores
decoded source headers, world-coordinate points and compact contact-index arrays
in 4 MiB chunks, publishing their descriptor only after all writes commit.
`dense-city-data.js` restores the source/contact accessors directly from these
arrays. `city-model-cache.js` stores finished per-chunk/LOD geometry and instance
arrays; shared template vertices, live materials, callbacks and GPU objects are
recreated. Previously visited near variants are also saved. Used compressed
images and small version manifests share the cache; manifests are checked online
and can fall back to the last saved copy when unavailable.

Source hashes, architecture and explicit source/model schema revisions determine
cache identity. Bump the model revision when changing templates, facade colours,
triangulation or serialization; bump the source revision for coordinate/index
rules. Corrupt records rebuild independently. Old airport generations are
pruned after the replacement prepares successfully. Storage denial, insufficient
quota and interrupted writes fall back to ordinary online preparation and never
change flight contacts, scores or geographic coverage. The progress UI reports
local read/save phases; GPU residency remains bounded independently.

`tests/city-persistent-cache.test.mjs` checks source/contact equivalence, model
round trips, corruption, version isolation and unavailable storage. With a
dedicated CDP browser, `ops/check-city-persistent-cache.mjs` checks cold/warm JFK
in separate pages with HTTP cache disabled, blocks large files on the warm pass,
repairs one damaged model and exercises storage denial. Its partial-write checks
import the pure storage module from the existing local Vite server on 18083.

Recorded local JFK preparation took 33.23 s cold and 18.09 s warm (both pages
used disabled HTTP cache). The warm page restored all 1,412 prepared variants,
built zero models, skipped source download/decompression/indexing and made zero
large city-file requests while those URLs were blocked. Damaging one model
rebuilt only that model. Real IndexedDB quota failure and cancellation tests
left partial source writes unpublished; denied storage still loaded Changi.
These timings describe this browser/environment, not a general performance
guarantee. Evidence: `qa/city-persistent-cache-browser.json` and
`qa/city-cache-warm-zh.png`. Native regression passed 342 tests and static
hosting passed four tests.

Large runtime databases and imagery now use the same versioned OSS store as
recorded radio. The checked-in lock contains exact byte counts and SHA-256
identities; binary parts are no longer duplicated in the source tree. CI restores
a shared content cache, downloads missing pinned files, and runs the usual full
checks locally. Airport geometry and synchronous flight definitions remain in
source; moving those to asynchronous loading is a separate change.
Kansai reuses the mapped-city loader and persistent source/model cache. Native
building flags reserve bit 64 for the `ms/` source-row identities of supplemental
Microsoft geometry; OSM/EAB formats and other airports are unchanged. The offline
checker is `ops/check-kansai-city-data.mjs`. Optional GSI acquisition, source
context extraction, roof sampling and packing are documented in
[Kansai city notes](../game/src/airports/data/KANSAI-CITY.md). GSI tile pixel
spacing must remain distinct from unknown original photo dates/resolution.

`ops/check-kansai-city-scenes.mjs` supplies seven isolated rendering cameras;
`ops/check-kansai-city-game.mjs` exercises real UI/keyboard/pointer inputs;
`ops/check-kansai-city-cache.mjs` verifies cold/warm restoration with large files
blocked on a fresh page. All accept a local URL and `PILOT_CDP_URL`.
The regional photo encoding budget retains quality 91 near the airport/coast
and uses quality 85 for 6 km regional cells; the original working rasters still
drive roof colours. Large Kansai runtime bytes are included in the same verified
versioned OSS asset store. Source caches remain outside the checkout.

## Daxing regional city data

Daxing reuses `loadMappedCity` with a source-frame-specific footprint pack and
same-pass Sentinel-2 mosaic. `ops/fetch-daxing-city.py` acquires only geometry ZIP
members, two 10 m visual COG windows and the verified dated Hebei/Beijing PBF;
source caches remain outside the checkout. Original WKT transforms and native
footprint roof sampling are mandatory. Ordinary builds verify included outputs,
with large binary bytes restored from the pinned OSS cache.
The isolated scene, actual game and persistent-cache fixtures are
`ops/check-daxing-city-scenes.mjs`, `ops/check-daxing-city-game.mjs` and
`ops/check-daxing-city-cache.mjs`; all accept a local URL and `PILOT_CDP_URL`.
[Source and rebuild notes](../game/src/airports/data/DAXING-CITY.md).

## Cruise transition and prepared destination worlds

`views/cruise-transition.js` owns a presentation clock, the measured-velocity
visual aircraft, and a separate recorded climb-request/clearance/readback radio queue. It leaves the
qualified physical aircraft/evidence untouched until an opaque black frame has
been committed by React. `advanceFlight` / `advanceSimulation` / `advanceAtRate`
accept an optional `onCruiseSkip` hook; native callers keep immediate cuts while
App intercepts the same qualified automatic event and drops the remaining 4x
batch. Manual early skips enter the same state machine.

`views/airport-world-manager.js` retains one foreground world and at most one
prepared destination. Desktop preparation waits for the departure to be ready.
Touch devices also wait until the aircraft has left the departure and initial
climb phases. Preparation uses the existing processed IndexedDB caches and
keeps destination contact data inactive. `views/destination-preparation.js` creates the landing preview from the
base airport mission and a separate selected runway, preserving the airline's
aircraft, mass and landing configuration. The preview's airport frame must match
the prepared world, including runway variants such as `jfk@04L`.
The prepared intro camera is rendered, its visible image/model work is awaited
and rendered again before progress reaches 100%. A continuous handoff requires
this completed preparation; a manual skip can promote the world under full black
and hold there until warming finishes. Failed loads retry while the physical
preview clock is held. Cancelled callbacks cannot affect a replacement world.
During a manual skip, inputs are blocked by the overlay, root capture handlers
and ref guards.

The selected live camera is B: cut overhead, follow for one second, then roll
into a close upward view, fading at 8.5–9.5 seconds. `cruise-camera-track.js`
supplies the aircraft-relative observer track to the game.
The game rotates that offset by actual heading and targets the current rendered
aircraft, retaining terrain/building constraints and the saved player view.
The actual pose, measured velocity, configuration and source world continue
through the presentation; no illustrative altitude or climb is substituted.
Only the observer rolls. Recorded radio plays at normal 1× independently of
the camera. The source scene fades on its existing schedule; unfinished speech
and subtitles continue under black. Browser playback holds each line through
its actual media end, including buffering, before switching airports; muted or
unavailable audio falls back to measured durations. The final transmission gap
and destination loading must also finish before destination fade-in. Neither
the speech hold nor loading consumes destination simulation time.

The three Chinese and three English `airline-cruise-climb-*.mp3` recordings
request and clear climb to FL330 and read back the clearance. They never claim
cruise has already been reached at the departure skip altitude. Regenerate base
lines with `python ops/generate-journey-radio.py --event cruise-climb --staging-dir qa/radio-climb`,
then rebuild the Chinese cast and dry pilot variants.
`ops/check-cruise-transition.mjs` flies through real UI controls, records readonly
camera/flight samples and delays the destination request to verify black holding.
Its browser-side pilot uses DOM control events, never flight pose/state setters.

## Shared New York region

JFK/LGA operations and US1549 use `regions/new-york.js` and the common
`loadNewYorkCity` pipeline. The 80 km region has one horizontal source frame,
shared buildings/photography/tidal masks/vegetation/road sources, and separate
scene IDs, active-airport rules, height datums and prepared geometry. City IDs
in the menu do not determine scenery ownership. LGA is a separate operational airport under the same New York menu city.

LGA's flight frame follows runway 04. `regions/runway-city.js` leaves source
arrays canonical and bridges camera, parent transforms, photographic roof UVs
and live contact queries into that frame. The rendered terrain is the same
canonical triangular mesh transformed into the runway frame; contact samples
that grid rather than resampling a rotated DEM. Airport grading includes both
operational airports. See [LGA data notes](../game/src/airports/data/LGA.md).
The released vegetation manifest is retained; revision 3 uses `woodlands-v2.json`.

Raw imagery, decoded building arrays and compressed road/vegetation sources use
the `new-york` IndexedDB owner. Prepared geometry stays under each scene owner;
pruning one variant cannot delete another variant or shared sources. Existing
per-scene decoded building caches migrate into the common source cache. Historical
skyline suppression and winter branch/crown rendering remain profile choices.
`new-york-city-data.js` shifts archived building bases into the scene datum and
lowers floating bases onto the updated bank grid, using the same records for
rendering/contact and preserving original source arrays and building heights.

Tree positions/colours/heights are prepared offline into one checksummed MSL
array pack, shared by the two profiles. Runtime adjusts the scene datum and
restores typed arrays instead of regenerating approximately 1.19 million trees.
Source-polygon generation remains a checked fallback; processed cache hits skip
both the source polygons and prepared-pack transfer.

The canonical manifests are under `public/assets/cities/new-york/`; immutable
photography, masks and unchanged road tiles retain their existing paths. Road
streaming follows the aircraft, with at most 28 wanted/32 resident tiles, a
bounded fleet and distance-based minor-road detail. Winter trees use shared 3D
branches at all LODs and retain evergreen crowns. Forest placement is sourced;
park cover, individual positions/heights and traffic volumes are estimates.

Offline data rebuilds use the NY/NJ PBF identities already recorded in the JFK
building pack:

```bash
python ops/build-nyc-woodlands.py --new-york <ny.osm.pbf> --new-jersey <nj.osm.pbf>
python ops/build-airport-traffic.py --airport jfk --regional --extent 40000 --output public/assets/cities/new-york/traffic-v1.json --pbf <ny.osm.pbf> --supplemental-pbf <nj.osm.pbf> --reuse-regional-manifest public/assets/cities/jfk/traffic-region-v1.json
node ops/build-nyc-region-metadata.mjs
node ops/build-nyc-tree-models.mjs
node ops/check-nyc-region.mjs
```

The Python rebuild needs osmium, Shapely and Pillow; ordinary build/test uses the bundled
compressed derivatives and the offline Node validator. Read-only telemetry adds
`city.regionId`, `city.season` and `city.sharedSourceCache` alongside the existing
forest and traffic statistics.

## Source-mapped woodlands

Mapped cities load `woodland-world.js` alongside the shared building renderer.
`woodland-data.js` generates deterministic stands from source polygons, applies
source/airport exclusions and provides the independent obstacle index. Processed
fine/far arrays use the existing chunked persistent cache; shared volumetric
templates and spatial LOD control drawing cost. The foreground world's activation
installs contacts, and disposal releases them. Read-only diagnostics live under
`window.__flightSim.stats().city.woodlandStats`.

[Woodland notes](../game/src/airports/data/WOODLANDS.md) cover sources, estimates,
cache identity, contact envelopes and targeted validation.

## Initial departure data

See [Initial departures](DEPARTURES.md) for the six pinned chart sources, MSL
conventions, real fix coordinates, game radar/handoff boundaries and validation.
Changes to a prefix must preserve the force model and pass the physical
30-route departure tests as well as restriction fixtures.

## Mission recording and debrief

[Replay notes](REPLAY.md) describe the full session-only flight recording, segment
boundaries, latest-attempt highlights, independent camera/playback clock and
result-screen controls. No flight recording is persisted, and the full-flight
player is not exposed. `game/tests/replay.test.mjs` covers sampling, interpolation,
retention, scene boundaries and playback; `ops/check-mission-replay.mjs` verifies
normal success and failure results through actual flight controls.

## Historical US1549 scenario

[Scenario design and acceptance notes](HISTORICAL-US1549.md) describe the historical scene profile over the shared NYC region, crew decisions, continuous manual handover and water dynamics.
`game/src/history/` owns the scenario, its bilingual crew script, independent
progress and marked presentation scenes. `sim/water-contact.js` owns swept first
contact, hydrostatic/hydrodynamic forces, damage, flooding and evacuation state.
Normal runway assessment and ordinary mission progress are independent.

Opening and rescue scenes run on private visual copies and independent clocks.
They never modify flight evidence. Session recording starts at the actual bird
strike and seals at the physical result; optional history channels preserve
water contact and control-source data without changing packed flight columns.
The rescue scene precedes the ordinary result replay. Practice never writes
formal historical records; guided/challenge records are separated by revision.

`game/tests/us1549.test.mjs` covers physical outcomes and control-only numerical
flights. `us1549-experience.test.mjs` covers presentation isolation, crew timing,
cast integrity and scoring boundaries. `ops/check-us1549-ui.mjs` verifies a formal
flight or final approach through real UI decisions and captured pointer-stick
input, using read-only telemetry for its test pilot. `ops/check-us1549.mjs` runs
as part of test/build; add `--audio` to measure all speech with ffprobe.

US1549 revision 3 adds `history/navigation.js` and `us1549-tuning.test.mjs`.
`ops/check-us1549-ui.mjs` accepts `full`, `practice` and `return`; the return check
uses the actual early-takeover button, runway selector, captured sidestick, gear,
flaps and brakes. `ops/us1549-ui-pilot.mjs` is QA-only control-event code, not a
runtime autopilot. Optional `PILOT_QA_NO_RASTER=1` suppresses only raster calls
while retaining complete contacts and physical simulation; captures restore it.

US1549 决策分支与选项排序回归位于 `game/tests/us1549-decisions.test.mjs`。浏览器脚本 `ops/check-us1549-ui.mjs` 的 `return-formal` 模式通过真实题卡完成 LGA 正式交接与手动备降；`return` 仍覆盖提前接管练习。选项 ID 独立于显示顺序，QA 不按按钮序号选择。

水上迫降 HUD 的只读模型和组件位于 `game/src/history/ditching-guide.js`、`DitchingGuide.jsx`，建议范围复用 `sim/water-contact.js` 的评分目标。`tests/ditching-guide.test.mjs` 覆盖阶段中性提示、实际构型、重量、首次入水冻结和水相对坐标。浏览器验收可设置 `PILOT_QA_CHECK_ENTRY_GUIDE=1` 运行 `ops/check-us1549-ui.mjs` 的 `practice` 模式，采集实际进近/拉平/入水阶段并核对首次接触记录。

Failure presentation checks: `tests/failure-presentation.test.mjs` and
`tests/failure-audio.test.mjs` cover evidence-based incident classification,
casting, overlap, pause/mute/skip/language behavior, media stalls and stop races.
`ops/check-failure-audio.mjs` validates every bundled recording/mix, source hash,
caption, voice and measured cue boundary as part of tests/builds.

`PILOT_CDP_URL=http://127.0.0.1:19337 PILOT_QA_LANG=zh node ops/check-failure-intro.mjs http://127.0.0.1:18097/ history` flies the declared
US1549 final-approach practice into an actual impact using ArrowUp. `airport`
selects JFK landing through the real menu and checks a solid-surface collision.
The optional `PILOT_QA_CANCEL_CHECKS=0` omits extra retry/skip/menu trials. The
checker samples real playback RMS, records the actual Web Audio output, checks
voice overlap/normal speed, fixed failure evidence, black/captions, small-screen
controls and failure-first replay. Long flight segments suppress raster draws
only; source collision/scenery, dynamics, UI and audio remain active. Captures
restore rendering. All evidence belongs under ignored `qa/`.

Successful water-rescue coverage is in `tests/rescue-media.test.mjs`; media and
source/role identities are verified by `ops/check-rescue-audio.mjs` during builds
and flight tests. Set `PILOT_QA_CHECK_RESCUE=1` and `PILOT_QA_NO_RASTER=1` when
running `ops/check-us1549-ui.mjs <url> practice` to fly a real final approach,
record the actual rescue output, and verify all voice parts, pause, language
switching, frozen results and natural transition into highlights. Without that
flag the same real flight checks the skip path. No standalone public review page
is generated.

`tests/history-opening.test.mjs` checks normal cover dialogue, source-state
isolation, the real two-second post-strike trajectory, skip/pause behavior,
bounded smoke and the synthetic impact/wind-down spectrum. Run
`PILOT_CDP_URL=... PILOT_QA_LANG=zh node ops/check-history-opening-ui.mjs <url>`
(or `en`) for real-menu browser evidence: recorded radio/SFX output, bird/smoke
capture, paused impact, automatic cockpit handover and the shortened opening.
The checker observes real scene/effect statistics and sends normal controls;
it does not assign aircraft motion, engine faults or outcomes. Software-GPU
runs suppress raster calls between captures while keeping simulation, contact,
scene updates and audio active. Captures restore rendering and invalidate the
viewport before sampling the actual frame.

### Aural fault lifecycle

`sim/alerts.js` maintains bounded active alert state and acknowledgement revisions
inside the physics step, including historical flight. Failed engines are distinct
from deliberately switched-off engines. A single-engine/system caution chimes once;
dual failure uses a short electronic cue at 5.7-second intervals. C or the dedicated
alert button acknowledges current cues without repairing faults or confirming an
unrelated checklist. New/escalating faults can chime again. Existing stall/terrain
voice warnings retain priority; speech ducks the electronic cue.

`audio/alerts.js` synthesizes a shared small mono buffer and allows one active cue.
It follows simulation/recorded time, stops for pause/mute/results, and releases its
source on disposal. This simplified alert scheme is not an aircraft ECAM trainer.
Regression coverage: `tests/alerts-replay.test.mjs`.

The historical NYC water supplement and its reproducible masks are documented in
[HISTORICAL-US1549](HISTORICAL-US1549.md#upper-hudson-water-coverage).
`isSeaLevelWater` selects marine water and explicitly marked source tidal faces;
JFK and US1549 share the NYC tidal supplement and water masks, with each scene
applying its own MSL offset. `loadMappedCity` maps each water mask through its own bounds instead
of assuming photograph and mask extents coincide. Check the upstream water
contact fixture and mask pixels before publishing water-source changes. Native
upstream flight QA uses `ops/check-upstream-hudson-ui.mjs`, which reads telemetry
and sends normal sidestick/key controls, never flight/result setters.

## Continuous-flight checks

`ops/check-airline.mjs <url> continuous lga-jfk exterior` uses native menus and
controls for an uninterrupted flight. The old `auto-cruise` browser mode has
been replaced by `continuous`. `ops/check-cruise-transition.mjs <url> manual`
checks the optional player-requested cinematic. See
[continuous flight](CONTINUOUS-FLIGHT.md) for state handoff, coverage and
simulation regressions.

## Shanghai height validation

`ops/building_heights.py` validates finite, bounded height and floor-count tags
before the Shanghai authoring pipeline generates render/contact geometry.
Malformed floor strings fall back to the existing deterministic neighbourhood
height estimate; they are not clamped into a 700 m building or interpreted as
a guessed floor count. Safety limits are importer assumptions, not verified
measurements. Existing zero-level/below-ground minimum models and explicit
landmark heights retain their established treatment. Run the import checks with
`python3 -m unittest discover -s ops/tests -p 'test_building_heights.py'`.

The source-tag anomaly at OSM `way/1371593537` (121.283043 E, 31.185610 N)
is retained in the pinned source evidence; its model uses a 58.27 m estimate.
`game/tests/shanghai-height-data.test.mjs` checks the prepared database and shared
roof/contact geometry in Pudong and two Hongqiao runway frames.

## Background audio and playback

`App.jsx` keeps simulation and media clocks active in both orientations and
when the page becomes hidden. Visibility controls canvas rendering. Manual
pause, mute and loading gates still govern playback. Blur releases held
controls and temporary acceleration. Rotation releases held inputs while
preserving the camera, throttle, progress and pause state.

While an airline briefing is open, session storage keeps the pending selection.
After a page restart, the pilot can retry that flight or edit it. Starting the
flight or returning to the menu clears the pending selection. Storage denial
disables restart recovery. The diagnostics export includes up to 40 milestones
in `summary.dispatch`, retained in the same tab across reloads when possible.
Times are Unix milliseconds. Look for a new boot and navigation type, an
explicit menu action, a resource failure or a lost WebGL context. A boot alone
cannot identify why the browser restarted. Optional heap readings are in MiB
and exclude GPU usage. Geometry and texture counts are renderer counters.

Touch flight uses the safe viewport in `game/src/touch.css`. The cockpit keeps
its authored aspect ratio. Tap an instrument to inspect it and use its controls
in a single live window. Exterior view retains its instrument and autopilot
toggles. Both views share the stick and throttle. With a local static build and
a CDP browser, run
`node ops/check-cockpit-zoom.mjs <url> smoke a320 b747 classic` for the
[panel acceptance checks](qa/cockpit-zoom.md) and
`node ops/check-pitch.mjs <url> portrait phoneViews landscape english desktop`
for the layout and control checks. Run `rails` separately for live captions
and `replay` separately for the opening transmission, failure audio and replay
transport.

`ops/check-background-audio.mjs` starts Hongqiao arrival practice through real
menus and input, disables the QA helper's focus emulation, and opens another
actual browser tab. It checks that hiding the page pauses the flight and
intro clocks, silences the engine and holds the radio cursor until the player
confirms resume. It also checks manual pause and mute across tab changes.
It never assigns an aircraft pose or fabricates visibility. Run it against a
production build with a dedicated CDP browser:

```bash
PILOT_CDP_URL=http://127.0.0.1:19338 node ops/check-background-audio.mjs https://flight.awsdev.renorzr.top/
```

## Hong Kong layout versions

The ordinary VHHH/HKG registry entry uses the modern three-runway layout. Cathay 780 uses historical runway 07L through the `hongkong-2010-v1` airport ID, which resolves to the current `vhhh/2010-v2` layout. The historical layout stays separate from the ordinary HKG practice and route planner. Baseline-plus-patch authoring expands offline into two complete, independently hashed runtime snapshots; gameplay never applies a patch or falls back across eras. `npm run test:hongkong` (in `game`) verifies layout, coast/contact, cache and physical flight integration. Normal builds stage the small pinned source derivatives for Backend deployment without publishing assets separately. See [source, precision and rebuild notes](../game/src/airports/data/HONGKONG.md).
## A330-342

`npm --prefix game run test:a330-342` checks independent geometry/Trent rig,
2K/4K paint hashes, AF447 byte preservation, storage and recorded identities,
selected-runway admission and force-integrated normal flights including a
continuous Hongqiao–Pudong journey to parking. `ops/check-a330-342-ui.mjs`
uses a finished static build and real keyboard/pointer/touch events. It keeps
real rendering enabled, checks the comparison page's decoded compressed
textures, planner preferences, runway choices, takeoff and landing.
`PILOT_QA_MENU_ONLY=1` restricts that browser check to resource/menu checks;
it is not flight evidence. Logs and images belong in `qa/a330-342/`.

The HK acceptance tools use a frozen static build and the existing CDP connection:
`node ops/check-hongkong-menu-ui.mjs <static-url>` checks the historical list in both languages, starts Cathay 780 on historical 07L,
and checks modern practice, all six runway labels and HKG–SIN selection.
`check-hongkong-ui.mjs` covers cold/revisit era isolation using modern practice and Cathay 780,
and `check-hongkong-baseline-ui.mjs` records cold reference-airport timings.
`check-hongkong-flight-ui.mjs <static-url> <practice-id>` drives full taxi and
practice flights for `hongkong-takeoff` and `hongkong-landing`; `check-hongkong-route-ui.mjs <static-url> <route-id> <HK-runway>`
drives the airline checks. Normal checkpoint practice is distinct from a clean
qualification. See [the HK verification record](HONGKONG-VERIFICATION.md).

Set `PILOT_FULL_ARRIVAL=1` for the HK return-route browser check to disable the
labelled arrival-taxi cut and drive the entire C7–N24 surface route. This is
recorded separately from the two ordinary route checks. Its longer time budget
covers the approximately 4.8 km physical ground route; departure-taxi/cruise cuts
remain explicit player controls.
