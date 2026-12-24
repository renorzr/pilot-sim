# Shanghai shared source region

Hongqiao (SHA/ZSSS, active 18R) and Pudong (PVG/ZSPD, active 17R) have independent
runway/mission frames and one shared Shanghai city/terrain/cache region. Both
fields' seven runways and OSM terminal footprints are visible from either field.
The menu groups them under Shanghai, with explicit airport dropdown selection.
The shared Shanghai renderer uses logarithmic depth and ordered ground-surface
bias to keep thin pavements, paint and terminal roofs stable at aerial viewing
distances. The depth bias changes rendering only; source geometry, collision
heights and source registration stay shared.

Existing mission IDs and record order are preserved; there are now 90 directional
flights and 20 airport practices. SHA/PVG transfers use low terminal altitudes and
can be flown continuously or explicitly skipped when stable.

`ops/build-shanghai-data.py` extracts the pinned Geofabrik Shanghai 2026-12-01
snapshot, OurAirports airport/runway identifiers and elevations, and Mapzen
Terrarium DEM. The 18R OurAirports endpoint pair is rounded/inconsistent with its
3300 m published length: source OSM centreline way/1477848219 corrects that pair.
Pudong's OurAirports 15/33 has missing coordinates; OSM way/438751979 supplies its
scenery endpoints. No endpoint is invented to meet a takeoff length requirement.
The OSM coastline is polygonized with the mainland shoreline, western source-bound closure and island holes;
rendering, water classification and the shared DEM use that source.

Pudong stand 108 uses its source lead-in. Hongqiao stand 410 uses the source
parking-position node and an explicitly estimated connection to the nearest
source taxiway because complete marked lead-ins are absent. Taxi routes and exits
follow the source graph. Pudong's cleared entry continues along D6 source ways
469923825 and 89371225, matching the ground centreline, navigation inset and
off-route assessment. The hold/skip heading follows that same tangent. A smooth
100 m alignment entirely inside 17R bridges the source curve's 11 m offset from
the operational axis, followed by 50 m on centreline; its yellow paint uses the
same entry points. Stop/CG offsets and runway alignment curves are game
estimates; inactive-runway crossings assume crew/ATC coordination without traffic.
Runway lead-on/lead-off paint now shares the operational routes at every airport.
Yellow paint is kept beside the white centreline instead of overlapping it, and
exit markings extend parallel to the axis before the curved connection. Only
the paint is offset/rounded; navigation, the cleared stop and physical pavement
remain in their original frames. Exact surveyed paint positions are unavailable.

`ops/build-shanghai-city.py` exports approximately 145k OSM building footprints,
with tagged height/levels where available and deterministic height/facade estimates
elsewhere. Roof colours sample the local satellite image. Trees use source forest
polygons and estimated cover in parks, with airport, road, building and water
exclusions. Roads use the existing shared road graph, traffic profiles, nearby
camera/aircraft LOD and persistent cache; regional data follows aircraft position.
Terminal facade bands, roof lights and construction heights are original visual
estimates based on OSM outlines, not manufacturer CAD or surveyed geometry. The same terminal/roof-light descriptors drive rendering and collision queries; city footprint exclusions do not make terminals pass-through scenery.

### Hongqiao terminal coverage

The pinned 2026-12-01 extract represents T2 as relation/21913345 v1, with
untagged outer ways 70364442 v21 and 1576050063 v1. The assembled polygon
has 89 coordinates including closure and no holes. T1 is way/93184730.
`ops/shanghai_terminals.py` assembles terminal areas from the original PBF
independently of the way cache. Both packs append these records after route
generation. Pudong way/39023151 is a separate Terminal 2.

No jet bridge axes are tagged in this extract. The 44 T2 and 13 T1 static
retracted bridges are estimates. Each derived axis records its source terminal
and gate node. Apron gate nodes give the direction from the nearest wall,
with a six metre setback along the nearer edge at corners. For gate nodes
on the wall the nearest parking node supplies the direction. Estimated lengths
are capped at 20 m and 18 m respectively. The cab, tunnel, support and rotunda
use the same oriented boxes for visible surfaces and obstacle queries.

Stand 410 looks west at a separate long apron building (way/633747369).
Its untagged height uses a 14 m industrial estimate in place of the random
63 m residential block. Shanghai's 60 km source radius is centred at Pudong.
Starting the district fade at 82% (49.2 km) keeps the Hongqiao field, about
44 km from the origin, fully opaque under multisample coverage. The 18–30 km
camera distance fade still applies. Regional model revision 3 retires old
generic terminal extrusions while preserving the decoded source arrays.

For WebGL review, `terminalRun(name, timeOfDay, count)` in the fixed-camera
entry returns frames with camera and aircraft metadata. Use `stand-cockpit`,
`stand-exterior` and the same suffixes for `taxi` and `landing`. The latter
two advance the normal simulation using the test pilot. The Hongqiao
`from410`, `t2` and `t1` cameras supplement these with architectural views.
The aircraft starts at the default stand for these fixed views.

Four Lujiazui landmarks have original recognition meshes in
`shanghai-landmarks.js` and `shanghai-landmark-world.js`: Oriental Pearl's spheres,
tripod and aerial; Shanghai Tower's tapered, 120-degree rotating rounded triangle;
SWFC's tapered prism and open trapezoidal portal; and Jin Mao's octagonal setbacks,
eaves and spire. The small facade atlas is generated locally in memory. These
models retain their pinned OSM footprint centroids and source heights (632 m,
492 m and 420.5 m); Oriental Pearl's missing source height uses the Shanghai
government's published 468 m. Widths, subdivisions, glazing and colours are
authored visual estimates, rather than surveyed architectural detail.

`data/shanghai-landmarks.json` records the four source IDs, original outlines,
snapshot identity and references. Their generic extrusions are suppressed in all
building LODs and contact candidates, while the original cached source arrays and
neighbouring buildings are retained. Shanghai scenery revision 2 invalidates old
prepared models without requiring the player to clear source caches. Footprint
exclusions also keep trees out of the landmark sites.

Rendering and contact share convex parts. Twist bands use the convex hulls of
adjacent rotating rings with identical boundaries; only buried internal caps are
omitted from rendering. Camera rays and swept aircraft probes use these same
planes, including the Pearl support gaps and the SWFC portal. Canonical Pudong
geometry crosses into Hongqiao through the shared source-frame transform, with
the matching elevation datum. Landmarks remain visible across city LOD changes.

Architectural references: [Gensler](https://www.gensler.com/projects/shanghai-tower),
[Thornton Tomasetti](https://www.thorntontomasetti.com/project/shanghai-tower),
[KPF](https://www.kpf.com/project/shanghai-world-financial-center), and
[Shanghai government / Oriental Pearl](https://english.shanghai.gov.cn/en-ScenicSpots/20231205/19a5f5184eca45728fd57a4d4c8efc61.html).

Imagery is Copernicus Sentinel-2 L2A, 2025-09-16, selected from the Microsoft
Planetary Computer catalog with complete same-day coverage and low cloud cover.
Native source resolution is 10 m; the shipped region overview is a roughly 36 m
RGB derivative to bound storage/GPU use. This is not high-resolution aerial imagery.
No Esri service or external runtime imagery service is used. Provenance, item IDs,
measured file sizes and SHA-256 identities live with the runtime manifests.

Routine radio uses existing location-independent phrases plus newly recorded
Hongqiao/Pudong, runway and stand fragments, in the approved E/G/H/J/Xiaoxiao and
Guy/Aria cast. `ops/prepare-shanghai-radio.py`, the shared recipe composer and
`ops/finalize-shanghai-radio.mjs` build complete fallbacks and timing budgets.
Credentials remain outside tracked files; no voice substitutions are made.

Sources: [OSM Shanghai](https://download.geofabrik.de/asia/china/shanghai.html)
(ODbL-1.0), [OurAirports](https://github.com/davidmegginson/ourairports-data)
(public domain), [terrain tiles](https://registry.opendata.aws/terrain-tiles/)
([attribution](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)),
[Copernicus Sentinel-2](https://planetarycomputer.microsoft.com/dataset/sentinel-2-l2a).
Initial SID fixes are from archived CAAC charts:
[ZSSS](https://yinlei.org/x-plane10/web/doc/ZSSS.pdf),
[ZSPD](https://yinlei.org/x-plane10/web/doc/ZSPD.pdf).
Only initial segments are reproduced; synthetic arrival guides are not real STARs.

Rebuild dependencies: Python osmium/Shapely/Pillow/numpy/rasterio, ffmpeg, and the
radio dependencies documented in `docs/RADIO-PHRASES.md`. Authoring caches and
source PDFs/PBF are optional QA files; a fresh checkout runs/tests/builds using the
bundled derivatives without downloading live geography.

## Fixed night lighting

The practice card and flight planner have separate Day / Night choices. Only
Shanghai practices and SHA–PVG transfers offer Night. Time of day belongs to
the flight, including the checkpoint and recording segment base. An absent
value is Day. There is no simulated clock, wind or surface change associated
with this choice. The fixed cool light at night casts no solar shadows.

Runway sides follow both airports' source endpoints. Approach bars, centreline,
green threshold, red end and angle-dependent PAPI emphasise the selected runway.
The selected departure route and gate provide green guidance and a local apron
light. Blue edge lights sample mapped taxiways. Spacings, colours, floodlight
locations and terminal illumination are visual estimates for this game, not
surveyed equipment. The emitters do not participate in aircraft contact tests.

Shanghai terminal glazing has a faint cool night floor. Only selected panes
add warm light. The extrusion UVs put each pillar at an integer bay boundary
and place the two rows either side of the horizontal rail. Static batches
retain these coordinates through USE_UV. Window light fades between 300 and
1,250 m. Roof lights keep their own low, cool emission. The day finish,
structure, contact shapes and city materials stay independent of this mask.

Street lights use source-way chainage in the shared Pudong frame. Motorways
use 48 m spacing, trunks 44 m, primary roads 40 m, secondary roads 38 m,
tertiary roads 42 m, links 34 m and local roads 65–85 m. Heights (5–11 m)
and spacing are estimates. The source has no surveyed median inventory, so
lamps follow one verge per carriageway. Core edges accumulate distance by
way. Regional tiles own half-open intervals of the whole route, even on
cache hits. An 8 m setback on each side of the 6 km core boundary avoids
crowding where the core export truncated the original way. This can widen
one gap. Tunnels have no street lights or visible traffic inside.

One point batch per traffic pool uses the same transforms, deck heights,
visibility and clock as the vehicle instances. The eye direction weights
the two headlamps and two tail lamps. Cars below the body pixel threshold
still contribute lights. Three-dimensional camera distance blends detailed
and simplified bodies across 1.4–1.6 km with complementary dither masks.
Bodies fade over 4.9–5.5 km. The seed selects a stable exit between 7 and
10 km with 1.4 km of fade, except for one eighth of major-road cars which
fade from 10 to 16.5 km. This uses the current road class for core cars.
Day mode keeps the original size and distance tests and hides both batches.

At night the two city mesh paths use the dominant wall axis and
world height in metres. A stable facade colour seed and cell coordinates select
individual lit panes and a sparser set of suites. Screen derivatives fade both
to zero as their footprints shrink. The ordinary wall diffuse colour is dark
and independent of the daytime imagery and pane pattern.

Landmark glass retains edge highlights and mechanical floors every 12 storeys.
Shanghai Tower and Jin Mao use eight estimated uplight beams on their glass
sides. These widen in local metres, decay exponentially with height and end at
105 m. Only the emissive term changes. The landmark beams add no draw calls.

District lighting uses the same Pudong source frame for both approaches.
A coprime stride distributes up to 1,200 candidates across a 1.5 km tile.
Building IDs select lit walls, colour and floors, with up to nine floor
bands on towers and a cap of 440 points per tile. Batches span 8 km and
remain resident across model swaps. Between 650 and 2450 m, resolved
panes give way to these points and a low average emission on upper walls.
Both fade from 18 to 28.5 km, within the 30 km city envelope.
Indexed masks exclude runways, aprons and OSM water, retaining island holes. A road over water must have an elevated deck at the
lamp station. Tunnels contribute no lamps.

At night, major roads use one point per physical lamp with one interpolated
alpha. A sparse subset remains beyond the road surface footprint. The
renderer reuses ready paths first and prefetches existing regional sources
within 30 km. Moving lights keep their own 18 km prefetch radius, including
minor streets within 11.5 km of a tile. It adds no distant road surfaces or
contacts. Tile references keep one full route per source ID through upgrades.
The renderer rejects whole route bounds before sampling individual cars and
reserves a separate regional buffer for 32,768 sets of four bulbs.
Static lamps survive surface eviction until 33 km. The original 16.5 km
cutoff still applies to moving traffic and airfield lights. Full local streets and major roads have separate readiness
weights. The core uses the same distance response without streaming.
There is no new asset pack or change to the prepared road model format.

For local review, include scripts/shanghai-views.html as an extra Vite entry
beside the app in an offline QA build. It uses createWorld with fixed cameras
and a separate scenery focus for city shots. From the repository root, point
PILOT_CDP_URL at a dedicated browser and run
`node ops/check-shanghai-night-ui.mjs <local-url> pudong hongqiao`.
For terminal comparisons, use the same fixture with both runtime revisions.
Run `node ops/check-shanghai-night-ui.mjs <local-url> terminals before` and
then `terminals after` on the corresponding builds at 1280 × 720. The latter
also returns to day in the same world and samples a short night pullback.
Hongqiao stand 410 is across the airfield from the mapped terminal. The
apron camera faces the exposed lower facade. Existing city geometry obscures
parts of the glazing and roof, so check skylights with the contact and
material tests as well as the unobstructed Pudong views.

For matched facade captures run
`node ops/check-shanghai-night-ui.mjs <local-url> facades before` and then
`facades after` against separate offline builds with the same camera fixture.
Repeat the two commands with `bases` in place of `facades` for the three
closer podium views. The output in `qa/shanghai-night/` includes camera vectors, distances, draw
calls, GPU-synchronised timings, stills and 36 frames per pullback. Count zero
in the log means one continuous frame without an intervening tile-settle wait.
Each sequence starts after a settled view. The frame is read directly from
WebGL before the compositor can discard the drawing buffer. Encode paired
frames from that directory with NAME set to homes or towers:

```sh
ffmpeg -framerate 12 -i "before-$NAME-%d.jpg" -framerate 12 -i "after-$NAME-%d.jpg" \
  -filter_complex "hstack=inputs=2,format=yuv420p" -c:v libvpx-vp9 -crf 16 -b:v 0 -row-mt 1 -g 12 "$NAME.webm"
```

The `bytes` argument instead of airport names clears that test profile's HTTP
and origin caches before each day/night pair. The normal game does not expose
these camera fixtures.

Use the same local command with `practice` to capture the live instrument
panels, retry, restore the checkpoint and reopen each airport by day.
For real control input through destination handoff, use
`PILOT_SHANGHAI_NIGHT=1 node ops/qa/run.mjs run -- node ops/check-airline.mjs <local-url> continuous sha-pvg cockpit`.
Repeat with `continuous pvg-sha` and `manual sha-pvg`. These browser checks end at
destination takeover. The Shanghai simulation tests continue to the stand.

For the moving light comparison run
`node ops/check-shanghai-night-ui.mjs <local-url> range before` and repeat
with `after` at a separate loopback origin. Use the current fixture for
both builds. The 800 × 450 camera follows regional/way/1213398060:false:2/0
across z=0, orbits with time held at 2.2 s, and retreats. Frames 51 and 52
sample the same core road at night and by day. A separate 12-frame pass
times drawing through GPU readback without JPEG capture.

For the traffic review use the same dedicated CDP setup and the command
`node ops/check-shanghai-night-ui.mjs <local-url> traffic` at 960 × 540.
The four cameras follow the source ways listed in shanghai-views.js.
Compare identical fixture builds with and without the runtime changes on
separate local origins. The measured frames advance 1/12 s per draw. The
separate `record` option captures only the 10 fps sequence, holding the
simulation clock for 12 frames during the first shot. The `pause` option
uses P in the normal Pudong night approach and reads the simulation clock,
core ticks and regional clock across pause and resume.


For the district comparison run
`node ops/check-shanghai-districts.mjs <local-url> before hongqiao pudong`
and repeat with `after` on a separate origin. Use the same fixture for
both versions. The geographic camera sweep records 73 frames at 640 × 360
followed by a separate rAF timing pass without canvas readback. Run
`node ops/check-airline.mjs <local-url> district sha-pvg exterior` and
`district pvg-sha exterior` for short, real-input night approaches to the
two destinations. These use airport practice and capture the displayed
game with CDP. They are separate from the matched camera sweeps.
