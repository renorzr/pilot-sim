# VHHH airport layout verification

The current revision is v2. The original v1 acceptance below is retained for
comparison and legacy-record support; it does not certify this revision.
See [v2 verification](hongkong/verification-v2.json) for current outcomes and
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
python ops/revise-hongkong-v2.py --cache qa/hongkong/sources
node ops/compile-hongkong-layouts.mjs --bootstrap
PILOT_HK_PYTHON=qa/hongkong/env/bin/python node ops/build-hongkong-terrain.mjs
qa/hongkong/env/bin/python ops/audit-hongkong-terrain.py
node ops/compile-hongkong-layouts.mjs
node ops/build-hongkong-ground.mjs
npm --prefix game run test:hongkong
PILOT_ASSET_CACHE="$PWD/qa/asset-cache" npm --prefix game run test:flight
PILOT_ASSET_CACHE="$PWD/qa/asset-cache" VITE_ASSET_ORIGIN='' npm --prefix game run build
PILOT_ASSET_CACHE="$PWD/qa/asset-cache" VITE_ASSET_ORIGIN='' npm --prefix game run test:sites
```

The fixed-camera browser review uses `ops/check-hongkong-scenery-ui.mjs` against
an internal frozen static artifact. It captures both revisions and both eras,
including normal, unlit and wireframe mountain views. It does not move a flight
or manufacture a completed mission. Actual taxi, departure and landing evidence
must come from separate flight-input checks.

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
