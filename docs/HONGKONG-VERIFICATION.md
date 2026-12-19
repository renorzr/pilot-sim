# VHHH airport layout verification

Modern practice uses revision 4. The event retains 2010 revision 2.
See [source and compatibility notes](../game/src/airports/data/HONGKONG.md)
for the independent build, gate restrictions and pinned archive catalogue.
With local assets prepared, the focused checks are:

```sh
node ops/compile-hongkong-layouts.mjs
node ops/build-hongkong-ground.mjs
node ops/check-hongkong-data.mjs
node --test --test-concurrency=1 game/tests/modern-airport-architecture.test.mjs
node ops/check-hongkong-gallery.mjs
```

## Archived revision 2 results

The remaining commands describe the original authoring environment. Do not
use historical import scripts to update today's surveyed inputs. See
[v2 verification](hongkong/verification-v2.json) for the historical results and
[the built scene review](https://flight.awsdev.renorzr.top/hongkong-review.html)
after Backend publication. This source task does not deploy or replace that site.

V2 source and inventory notes are in
[`HONGKONG.md`](../game/src/airports/data/HONGKONG.md#revision-2). The complete
geometry topology gate checks all triangles, upward winding, duplicate and
degenerate faces, nonmanifold edges and internal openings. Centimetre snapping
can collapse a coastal sliver into collinear edge junctions; the gate records
those explicitly and verifies geometric closure within 2 cm, rather than hiding
them as a zero-incidence-edge claim. Dense independently located natural-land
transects additionally compare rendered faces, collision and water classification
in every runway frame. Independent Land Department/CEDD Nei Lak Shan elevation
provides a coarse absolute-height control, distinct from contact/render equality.

Authoring commands use a task-local Python environment with numpy, shapely,
rasterio, scipy and Pillow. Regular builds consume committed pinned resources
and require no Python or credentials:

```sh
node ops/qa/run.mjs run -- sh -ec '
  python ops/fetch-hongkong-data.py
  python ops/revise-hongkong-v2.py
  node ops/compile-hongkong-layouts.mjs --bootstrap
  PILOT_HK_PYTHON=python node ops/build-hongkong-terrain.mjs
  python ops/audit-hongkong-terrain.py
  node ops/compile-hongkong-layouts.mjs
  node ops/build-hongkong-ground.mjs
  export PILOT_ASSET_CACHE="$PILOT_QA_RUN_DIR/asset-cache" VITE_ASSET_ORIGIN=""
  npm --prefix game run test:hongkong
  npm --prefix game run test:flight
  npm --prefix game run test:sites
'
```

The fixed-camera browser review uses `ops/check-hongkong-scenery-ui.mjs` against
an internal frozen static artifact. It captures both revisions and both eras,
including normal, unlit and wireframe mountain views. It does not move a flight
or manufacture a completed mission. Actual taxi, departure and landing evidence
must come from separate flight-input checks.

## Revision 2 measured acceptance

Current source and precise results are recorded in
[`verification-v2.json`](hongkong/verification-v2.json). The complete flight
regression passed 1,438 tests in 108 files with zero failures at `4ca910d`.
A later UI-only fix at `a2f145a` corrects the v2 historical attribution label
and displays the actual OSM-derived source credit in both v2 eras. Its
post-fix Hong Kong, production build, live-flight and replay checks passed and
are tracked separately. The retained v1 results below do not qualify v2.

The revision fixes distinct defects: the old rectangular airport override cut
natural Lantau slopes into sea; Terrarium colour decoding produced offshore
heights; missing Landsat swath became black collidable ground; independent
rounding made intersecting water polygons invalid. The v2 authoring pipeline
uses pinned numerical HGT, independent natural coastline controls, dated RGB
with an explicit missing-data policy, and precision-aware valid sea topology.
Missing-image land uses estimated neutral vegetation albedo, not invented
satellite photography. Both accepted water contact and clipped render faces
use those same per-era polygons. Coastal skirts close the visible cliff sides.

Both complete top meshes passed the topology gate: 182,150 modern and 186,721
historical triangles; zero degenerate, downward, duplicate, nonmanifold or
internal-hole faces. Each has two quantized collinear edge junctions whose
closure is checked within 2 cm. Runtime coastal skirts are counted separately
in geometry and GPU estimates. Natural-land transects check 404 locations per
era and all ten runway frames; roof/camera/contact rays and static N24 aircraft
envelopes are separately checked.

T1 now has varying wing/wave roof parts, branches, glass-coloured facades,
frames and eaves. Tiered towers preserve published tops; elevated bridge decks
retain under-deck clearance. The historical snapshot includes its estimated
2009/2010 satellite-concourse core, ten fixed bridge sections and SkyPier, while
modern midfield facilities, Sky Bridge and the new northern runway remain
modern-only. Roof and collision parts are generated once in a canonical era
frame and transformed together into runway variants. Heights/bridge details
marked as estimates are not promoted to surveyed facts.

The fixed fine terrain remains a full nominal 125 m mesh. Adaptive terrain
LOD was not added: the complete accepted mesh fits the measured budgets,
retains all mountain coverage and keeps contact independent of render distance.
Core building faces and shadows share one resident batch; original 2 km detail
cells retain their 3.5 km display distance. Cache keys include layout, resource
identity, generator and partition, with validated derived-array hashes.

| Actual 1280 × 800, DPR 1 sample | Lesson ready | Peak calls over 60 playing frames | City GPU estimate | Frame P95 (SwiftShader) |
| --- | ---: | ---: | ---: | ---: |
| Modern cold | 16.71 s | 145 | 35.6 MiB | 3050 ms |
| 2010 cold | 9.08 s | 135 | 32.2 MiB | 1783 ms |
| Modern cache revisit | 7.76 s | 149 | 35.6 MiB | 3933 ms |
| 2010 approach revisit | 6.01 s | 66 | 32.2 MiB | 2417 ms |

All four checks passed the existing 60 s / 150 calls / 64 MiB city estimate /
2 MiB selected-scene limits. The earlier real-frame overrun (153 calls, then
151 in intermediate batching) was excluded and fixed by batching; no faces or
shadows were removed. Rapid pending modern → 2010 → modern selections also
accepted only the final matching modern manifest.

Selected-scene logical resource totals are 1,940,309 and 1,757,130 bytes. This
is distinct from complete application traffic: the first modern sample fetched
about 76.8 MB including application, aircraft and audio, over uncompressed
loopback HTTP. Entry JS grew by 6.22 MB versus the retained v1 artifact; that
comparison also includes intervening default-branch changes. No total-app
2 MiB claim is made. Same-machine Kansai/Changi cold loads were 47.96/85.85 s;
their mean playing-frame times were 6158/3124 ms, versus 1806 ms for modern HK
cold. Their city scope and building density are much greater. Software frame
times, including the higher HK warm P95, are retained as measured rather than
claimed as hardware FPS or hardware GPU allocation telemetry.

Physical qualification uses trusted native CDP keyboard/touch/range controls
and read-only snapshots. The normal existing gate-to-handoff presentation is
retained; manual taxi distance excludes that presentation. The modern full
departure preserved the same flight through an actual KeyP pause/controller
handoff, with no checkpoint restore. Literal controller source and SHA values
are archived in [`input-driver-evidence-v2.json`](hongkong/input-driver-evidence-v2.json).
Existing historical practice keeps its A320 calibration; ordinary Code E
A330-342 behavior is additionally covered by deterministic connected-route and
full-arrival tests. This ticket does not add a CX780 engine-failure scenario.

| V2 native-input case | Score | Actual ground / approach coverage |
| --- | ---: | --- |
| Modern 07R landing | 85 | Both actual stability gates, touchdown and stop |
| Modern N24 → 07R | 100 | 4,795.25 m full taxi/entry; separate entry and takeoff clearance |
| Historical N24 → old 07L | 100 | 4,210.01 m full taxi/entry; no cuts or checkpoint recovery |
| Changi → modern 07L, full arrival | 85 | 5,882.70 m actual runway exit / C7 → N24; no arrival-taxi cut |
| Historical old 07L landing | 86 | Both actual stability gates, touchdown and stop |

All five cleared their mission with no impact or console errors. The ordinary
route uses labelled Changi departure-taxi and cruise cuts, recorded explicitly;
its HK surface travel is complete. N24 parking error was 5.50 m and heading
error 3.83°, inside the existing parking gate. The historical takeoff's manual
climb was oscillatory and completed its stability gate only at roughly 4,178 m
local altitude. That pilot trajectory is retained as a limitation, despite the
successful gate result; it is not described as an ideal 500-ft climb.

Visual inspection of the original historical replay exposed a stale exact
`2010-v1` UI comparison: accepted scenery identity was correct, but its corner
label said modern. The follow-up uses the era prefix and actual source list.
The failed display evidence is retained separately and is not final display
acceptance. Native modern and historical landing/replay checks verify the
post-fix label and source URL. The first replay checker also omitted a retained
page ID from one driver's report; resolving the ID from that driver's actual
output corrected the checker without changing application state. The first
post-fix flight also exposed stale browser HTTP cache: the server served the
new entry while the browser still ran the old module. That attempt is excluded.
The final follow-up disables and clears HTTP cache, reloads, and asserts the
actual entry module against the production index before accepting input results.

Backend owns publication. The committed 20-image gallery supports original PNG
access and root/Pages base paths; internal HTTP responses and hashes were
verified. Public HTTPS verification follows Backend deployment and is not
claimed by the Developer's loopback checks. The final internal HTTP server and
task Chrome were stopped; ports 18943 and 19333 were verified closed. No
public route or Caddy configuration was changed. QA logs, literal input drivers
and pinned sources remain available; the committed gallery remains for Backend
publication.

## Backend deployment repair

The first Backend publication of v2 failed its public Pudong resource hash and
was rolled back. The build matched the current `a54f…` pack, while the existing
unversioned Caddy compatibility route served the frozen `e702…` pack. Both the
compressed and decompressed hashes differed. This was a route/version mismatch.

The registered recipe now uses the same-origin `/_flight-assets` pack mirror.
Its content-addressed URLs match the staged files, leaving old compatibility
routes intact. Collection verifies every locked resource and rejects legacy
aliases; public verification still checks every published file. After merging the latest default branch `b19fdca` into this Ticket, 39 focused
URL/asset/tooling checks and a fresh build/site check passed. The exact
registered verification script passed 14,431 resources over a loopback HTTPS
fixture with a trusted test certificate. Corrupting the corrected Pudong URL was
still rejected. The fixture made no request to the stale legacy URL and was
closed after the check. No public publication or Caddy change was performed by
the Developer. Backend owns the actual retry and public HTTPS acceptance. The
final merged artifact has the identical full 14,431-file path/size/hash inventory
as the HTTPS-tested artifact; the verify-script hash is unchanged. This confirms
the final integration uses exactly the verified bytes.

See [the deployment repair evidence](hongkong/deployment-repair-v2.json) for
source hashes, observed public bytes, test scope and cleanup. Prior visual and
physical-flight evidence retains its recorded artifact/source scope; this repair
changes asset transport and packaging, with no navigation/contact/flight changes.

## Retained v1 verification

Source and geometry limits are documented in
[`HONGKONG.md`](../game/src/airports/data/HONGKONG.md). The ordinary airport uses
the modern snapshot; the two historical practice entries explicitly select
`vhhh/2010-v1`. Historical 07L/25R is the stable `vhhh/old-north` strip, now
07C/25C. Modern 07L/25R is a separate physical strip and is sea in the historical
water/contact tests.

The source baseline, explicit modern patch and expanded manifests are versioned.
The compiler rejects a different base hash, missing/duplicate stable IDs and
unresolved runway, navigation and ground references. Both published snapshots
are independently loadable; runtime code never overlays a patch on an active
scene. Only immutable DEM bytes are shared between their scenery manifests.

## Acceptance method

Browser evidence uses a frozen static build, real WebGL rendering, normal
keyboard, pointer and touch controls, and read-only flight observations. It
contains no pose, velocity, clock or assessment setters. AP1 is selected through
normal controls and manual input takes over below the existing 200 ft AP limit.
The normal labelled departure-taxi, cruise and arrival-taxi controls are allowed
in the two ordinary airline checks; each use is recorded separately. Full
outbound ground travel is checked in both browser practice editions.
A separate return flight disables the arrival-taxi cut and physically taxis
from the runway through C7 to N24; the ordinary two route checks use the
labelled stand cut and are not manual-parking evidence. Deterministic tests
also cover complete arrival taxi and Code E A330-342 operations. Deterministic
unit fixtures are not browser input evidence.

The software-rendered browser uses 844 × 520 at DPR 0.5 for flight controls;
performance and era-switch checks use 1280 × 800 at DPR 1. Rendering remains
active. Downloads are restricted to the internal self-hosted static server.
Backend owns the HTTPS acceptance-site deployment, which this ticket does not
replace.

## Precision limits

The 2010 chart registration is approximately 15 m; imagery is source-native
30 m and shore classification roughly 30–60 m. The shared historical terrain
is coarse (approximately 300 m). Some elevations, ground stops and taxi
connections are explicit simulator estimates. Nearby 2010 AIP editions and the
later historical threshold-height corroboration are identified in the source
notes. These inputs do not claim survey or certified navigation accuracy.
Individual historical jet bridges, obscured minor buildings and tree collision
layers are incomplete. N24 is Code E; the airport rejects an A380 instead of
inventing Code F clearance. This adds the airport and historical layout used
by CX780, not a CX780 engine-failure recreation.

## Development diagnostics

- The cold-cache checker created an empty IndexedDB before the application could
  establish its schema. It now checks existing databases first; restoration is
  asserted on revisit.
- A synthetic holding point left the aircraft nose at the protected boundary.
  Physical suspension settling exposed the missing clearance. All HK generated
  holds now include a five-metre margin; runtime runway protection is unchanged.
- The integrated default branch has an independent A330-342 geometry contact
  profile. The regression admission test now verifies its actual wheel support
  and body clearance while retaining suspension assertions for other profiles.
- Modern centre-runway directional takeoff lengths and the union of pavement
  are different quantities. The selector displays the published 3800 m length;
  the flight/contact mesh retains the complete pavement.
- Browser control delays exposed a full-tiller runway-exit overshoot, final
  lineup braking, and a high-gain takeoff centring excursion. Failed attempts
  remain in the ignored QA logs. Input drivers use bounded steering, actual
  native range controls and low-speed alignment; they do not change simulation
  physics or manufacture a completed flight.
- A physically completed return flight exposed an untranslated English fragment
  because translation lookup trims source keys. The dictionary now uses the
  trimmed key, with focused regression coverage; that failed QA attempt is
  retained separately from the final route qualification.
- One all-suite process exited 143 without a completion report or a test failure
  in its log. That attempt is not counted as a passing regression; its external
  termination cause was not established.

## Completed integration checks

The merged physical/scenery core at `5fceffa` passed all **106 registered flight
files / 1419 checks**, zero failures (4515.91 s, including preflight). The
isolated trimmed translation-key fix at `7d784cd` then passed **17 i18n/layout
checks**, the production build, and the independent hosting build plus four
adapter/HTTP checks. The runtime changes after the full regression are confined
to that dictionary key; subsequent source-note changes are documentation only.

The final static module is `assets/main-D-fAF9Uv.js`. Its cold modern / historical
scenes became ready in 12.24 / 12.82 s; the modern model-cache revisit took
12.75 s and restored ten visible building groups. The same artifact, viewport
and serial workload measured cold Kansai / Changi at 44.02 / 44.85 s. HK remains
within the frozen 60 s, 150-call, 64 MiB city-GPU and 2 MiB selected-source limits.
The source-byte metric excludes the application bundle and deliberate source
attribution downloads; it is not a claim about total application wire traffic.
The reference packs also cover their surrounding cities, so coverage differs.

The actual final menu exposes one HK city marker, six modern runway ends, and
3800 m published directional lengths in Chinese and English. Cold modern → 2010
→ modern and historical landing-view checks passed their layout/hash/request,
cache and rendering assertions without console errors.

Normal checkpoint rehearsal is recorded separately. It preserves the already
earned historical layout and full-taxi checkpoint, but deliberately leaves
`mission.practice` true and `levelCleared` false. A 100-point physical takeoff
following such a rehearsal is not counted as the clean end-to-end qualification.
The final flight table below contains only clean successful browser cases.
No case uses stage retry or checkpoint recovery.


## Clean browser flight results

The machine-readable [verification record](hongkong/verification-v1.json)
contains source/manifest identities, navigation data, all selected runways,
input acknowledgement timings, stability gates, touchdowns, ground measurements
and the actual use of labelled cuts. All seven cases cleared their level with
no impact or console errors. All three airline records and the final menu also
passed the explicit missing-English-translation assertion.

| Case | Result | Ground/cut coverage |
| --- | --- | --- |
| HKG 07C → Changi | 85 | Actual departure, landing and runway exit; labelled departure-taxi/cruise/arrival-taxi cuts |
| Changi → modern HKG 07L | 86 | Actual departure, landing and C7 exit; same three labelled cuts |
| Changi → modern HKG 07L, full arrival | 87 | **5867.78 m** of actual surface travel through C7 to N24; departure-taxi/cruise cuts only, **no arrival cut** |
| Historical 07L landing | 85 | Actual 1000/500 ft gates, touchdown and stop |
| Historical N24 → 07L takeoff | 100 | **3938.07 m** full taxi/entry, separate holds/clearances, physical takeoff; no cuts |
| Modern default 07R landing | 88 | Actual 1000/500 ft gates, touchdown and stop |
| Modern N24 → default 07R takeoff | 100 | **4755.49 m** full taxi/entry, separate holds/clearances, physical takeoff; no cuts |

The full-arrival case stopped 6.67 m from the estimated CG stop anchor with
0.48° heading error, inside the existing 8 m parking tolerance. Its maximum
sampled CG cross-track distance was 4.81 m. These are simulator measurements,
not source-survey accuracy. Historical/modern outbound sampled maximum taxi
cross-track distances were 30.54/15.02 m against the existing 34 m route boundary
and 1.5 s grace; no route failure or collision occurred.

Five cases use the final `main-D-fAF9Uv.js` artifact. The earlier HKG→Changi and
historical landing records used the earlier frozen artifact at `aaa4a04`; an
exact source comparison confirms identical physical/navigation/scenery code.
The excluded changes are only the published-length menu label/helper, the
trimmed translation key and source-note documentation. The final menu and
translation checks use the final artifact.

The final return driver stops under normal brakes before native throttle
adjustments, then restores the actual touch stick. An asynchronous cached-control
experiment left thrust unapplied; its precise focus/order cause is unknown and
that attempt is excluded. The validated stopped-adjustment protocol completes
both ordinary and full-arrival checks without changing flight physics or
assessment.

Public HTTPS deployment/verification is delegated to Backend after this source
phase. This ticket does not replace the acceptance site or publish an extra site.

The dedicated internal HTTP server and task Chrome were closed after acceptance;
ports 18943 and 19333 were verified closed. No public service or Caddy route was
changed. The pinned asset cache and original source inputs remain available.
