# Hong Kong International Airport — VHHH / HKG

The ordinary airport is `hongkong`, with one HKG city marker in the route planner
and 07R as the default runway. Cathay 780 uses the historical `hongkong-2010-v1`
airport ID, which selects the `vhhh/2010-v2` layout and historical runway 07L.

## Ordinary airport · revision 4

The ordinary layout is `vhhh/modern-v4`. Its complete inputs are locked in
`ops/assets/airports/hkg/source-lock.json`. Run from the repository root:

```sh
node ops/compile-airport.mjs hkg
PILOT_RUNWAY_AIRPORT=hongkong node ops/build-runway-ground.mjs
```

The airfield table is the modern CAD transcription. Movement, structures and
coast are the complete modern feature records separated from the archived
authoring edits. The final coastline contains the island rings directly. The
link survey carries vertex elevations and four grade rectangles in metres.
The immutable SRTM DEM, Landsat mosaic, clipped mesh and district cells are
reused by digest. Their bytes and the canonical displaced 07R origin remain
unchanged. There is no baseline expansion or patch execution in this build.

The parking extract uses Geofabrik Hong Kong 2026-12-18, ODbL, © OpenStreetMap
contributors. Each record preserves the source way ID, ref, tags and WGS84
nodes. The stop faces the terminal. N24 matches the previous three nodes and
remains the player gate for A319, A320 and A330-342. N26, N28, N30, N32, N34
and N36 are limited to 36 m span for simulation. Their routes are available
through `parkingOptions` and `parkingRoutes` without loading extra paths at
startup. N34 follows its curved lead. Its 07L and 25R arrivals cannot meet
the minimum turn radius and are excluded. These limits are simulator checks,
not published stand assignments.

## City renderer and recording compatibility

The surveyed mesh, optional regional stream and architectural components use
`loadMappedCity`, including its cancellation, activation and disposal rules.
Regional coordinates use the origin in the data. Solid parts supply both the
visible mesh and contact planes. Ordinary Hong Kong supports day and night.

Five archived editions are pinned by the recording catalogue. The event
requests its edition before flight creation. For a retained recording, await
`prepareRecording` before decoding frames. Each distinct layout is loaded
once and its digest checked before registration. The original airport and
runway frame remain valid aliases only for the matching edition.

The manifest, semantic digest and source frame identify shared terrain
and imagery. Old compressed bytes must still match the pinned length and
SHA-256. Prepared geometry additionally depends on the selected runway
origin, bearing, airport elevation, neighbourhood and architecture version.
Model format 4 validates the tile identity and array digest on restore.
Recordings resolve their layout before selecting a world, including modern
v1/v2/v3 and 2010 v1 under the original airport IDs.

Airport lamps and district windows use the shared lighting profile and
the edition's runway and water data. Historical events retain their fixed lighting.

## Sources and precision

The archived authoring inputs and their SHA-256 identities are in
`ops/assets/hongkong/source-lock.json`. `source-items.json` preserves the two
selected public STAC records, without signed URLs or credentials.

| Input | Edition / observation | Use and limits |
| --- | --- | --- |
| Hong Kong CAD AD2-80A | **8 April 2010**, reproduced on page 35 of the Airport Fire Contingent presentation linked in the lock | Digitized taxi centre lines, terminal, maintenance and tower footprints. Four physical runway endpoints register the stretched reproduction with an affine transform; approximately 15 m planimetric accuracy, not a surveyed airport mesh. Original chart and presentation photographs are not distributed. |
| CAD AIP archived AD2-8 | **26 August 2010** | Historical thresholds, 3800 × 60 m physical strips, displaced thresholds and declared distances. Numbering/dimensions are independently checked against the April chart and CAD CX780 report section 1.10.2. This is the nearest recovered full coordinate table; no April–August change log was recovered. |
| CAD AIP archived AD2-13 / AD2-14 | **24 September 2009 / 8 May 2008** | Historical LOC identifiers, frequencies and transmitter coordinates. AD2-4A **23 September 2010** supplies N24's first nosewheel stop. Apron connection, CG setback, holds and runway alignment are simulator estimates, not published clearances. N24 is Code E: ordinary HKG operations currently accept A319/A320/A330-342 and explicitly reject the A380 rather than claiming Code F ground clearance. |
| CAD eAIP | Effective **26 November 2026**, ADC-1 **29 October 2026** | Modern three-runway numbering, thresholds, declared distances, navigation aids and AD2.10 tower tops. The centre runway's directional 3800 m takeoff segments overlap; physical pavement is their union. Do not equate threshold separation, usable landing distance and physical pavement. |
| © OpenStreetMap contributors / Geofabrik HK | Download **12 December 2026**, PBF hash pinned | Modern taxiways, stands and airport building/coast outlines. ODbL 1.0. No modern OSM feature enters the historical snapshot. Incomplete construction is excluded. |
| USGS Landsat Collection 2 Level 2 | `LT05_L2SP_122044_20100326_02_T1`, **26 March 2010**; `LC08_L2SP_122044_20260202_02_T1`, **2 February 2026** | Independent dated RGB and green/SWIR water classification. Source-native 30 m; north-up overview about 37 m pixels. Shore precision is roughly 30–60 m; tiny islets, sea walls and shadows are simplified. Modern airport coastline is replaced by the pinned OSM island outline. USGS public-domain data; Microsoft Planetary Computer hosts source COGs. No live map service or generated photograph is used. |
| Mapzen / Tilezen Terrarium z10 | Pinned tile bytes; historical SRTM / GMTED composite, including SRTM **February 2000** | Shared 257² elevation samples over `[21.98,113.55,22.65,114.32]`. Nominal spacing about 300 m, approximate EGM96 MSL. Lantau, approach islands and northern hills remain terrain, independently of airport reclamation. Source attribution: USGS SRTM/GMTED and Mapzen/Tilezen; upstream attribution link is in the lock. |

The simulator uses a WGS84 tangent plane with radius 6378137 m. Geometry follows
endpoint-derived true bearings; magnetic variation is -2° (2005 edition) in 2010
and -3° (2025 edition) in the modern data. Printed true bearings and tangent-plane
bearings are preserved separately. Runway numbers are never used as geometry.
The airport is simplified: runways/apron are graded for the existing ground
model, not a surveyed vertical surface. Heights without source height tags are
explicit estimates. The three modern ATC towers use AD2.10 obstacle 13/14/24 maximum tops of 282.9/200.6/335.1 ft AMSL, converted relative to the airport datum, rather than treating these as heights above ground. Their pinned OSM footprints are simplified maximum-height prisms; tower tiering is not surveyed. The 2010 terminal and five supporting buildings are present;
fine jet bridges, obscured cargo buildings and minor obstacles are incomplete.
Unlike the other mapped cities, this pack does not enable the optional procedural
woodland or public-road vehicle layers. Vegetation is visible in the dated
satellite/terrain surface; it does not create individual tree colliders. The
registry declares these optional layer capabilities explicitly, and their
source-pack checks remain required for every airport that enables them.
They are omitted rather than filled from modern data. CAD reference documents
remain subject to their publishers' terms; their factual transcription does not
license their artwork. OSM derived modern databases retain ODbL, independently
of the game's MIT code. The complete runtime databases are downloadable from
each layout's self-hosted `airport.json`.

## Physical runway identities

| Stable physical ID | 2010 | Modern | Physical / declared distances |
| --- | --- | --- | --- |
| `vhhh/old-north` | **07L / 25R**, CX780's runway | **07C / 25C** | Historical physical strip 3800 m; 2010 LDA 3627/3626 m, thresholds displaced 173/174 m. Modern threshold positions and navigation are replaced, LDA 3629 m each. Modern offset takeoff-segment union is longer than 3800 m. |
| `vhhh/south` | 07R / 25L | 07R / 25L | Physical 3800 m; LDA 3640/3800 m. LOC frequencies change with edition. |
| `vhhh/new-north` | Absent, sea | **07L / 25R** | Physical 3800 m; LDA 3626 m each; 174 m displaced thresholds. Modern 25R has a 3.1° GP. |

Historical 07L is **22°18′39.30″N 113°53′52.68″E**. Modern new 07L is
**22°19′17.72″N 113°52′56.26″E**. Historical IZSL is **111.1 MHz**;
modern new-runway IZSL is **111.55 MHz**, centre IZSC **109.3 MHz**.
The localizer/glide-slope simulation uses the selected threshold frame, its GP
angle and crossing height. Modern crossing heights are read from the six pinned ILS charts (07C 50 ft, 25C 51 ft, 07R 51 ft, 25L 53 ft, 07L 56 ft, 25R 58 ft). Historical crossing heights are corroborated by the March 2012 chart archive; this later cross-check is not evidence of an unchanged 2010 profile. It is a straight simplified guidance model, not a
certified instrument procedure. Ordinary airline departures use explicitly
labelled simulator vectors after a 5000 ft MSL climb, with intermediate turns
no larger than 40°, rather than claiming a published SID.

## Archived authoring formats

- `layouts/base-2010-v1.json` is the immutable full semantic baseline.
- `layouts/modern-v1.patch.json` explicitly adds/replaces/removes stable IDs and
  binds the exact baseline hash. It changes navigation, shore, imagery, ground
  network and buildings as well as runways. No array-index patches.
- `archived-layouts.mjs` retains the original authoring checks for v1.
  Release staging verifies the frozen layouts and ground packages directly.
- Small, immutable derivatives live in `ops/assets/hongkong/resources/` and are
  staged to `public/assets/cities/hongkong/{2010-v1,modern-v1,shared}/` during
  ordinary offline builds. They are part of Backend's static artifact; no OSS
  upload or live-site replacement is required to build this ticket. Existing OSS
  packs, `siteUrl`, root/Pages URLs and old asset versions are retained.
  New radio files use `assets/hongkong-radio/v1/`, outside the inherited
  `assets/radio/` OSS prefix. Production URL checks cover this distinction;
  adding local files must not redirect them into an old immutable remote pack.
- The two layouts share **only immutable DEM bytes**. Meshes, shore/water,
  textures, building groups, derived collision indexes and runtime state are
  separate. Source geometry and collision remain available regardless of render
  LOD. Land meshes are clipped to the exact sea polygons while preserving the
  same barycentric terrain heights used by collision. Buildings use the same
  closed footprint and height for roofs/walls, camera rays and swept contact.
- Only the selected mesh/overview is requested. Airport and approach terrain are
  prepared first, then buildings in 2 km groups within 14 km of the camera.
  Manifest/blob hashes are checked before acceptance/decode. Persistent model
  arrays are atomic small bundles, read in batches of eight and checksummed; denied or incomplete storage rebuilds.
  The existing synchronous flight registry bundles both immutable vector/nav
  sources and the shared DEM for deterministic prediction. These belong to the
  application bundle, outside the selected scenery wire-byte metric. Inactive
  vector data do not create scene nodes, textures or a collision world; contact
  queries select the flight's exact edition and coordinate frame. No browser
  patch overlay is used.
- Cache namespaces include layout, revision, manifest and selected coordinate
  frame. Full historical airport IDs, `airportLayout` metadata, checkpoints,
  preparation and replay retain the edition. Missing versions fail closed;
  offline fallback must match the requested manifest, including its content
  digest. An old async world cannot replace the active world's data.
- Whole 07C/25C runway utterances and N24 preparation use the existing cast and
  DSP. Thirty new complete takes passed exact whole-utterance ASR audit;
  uncertain directed takes were replaced by plain-text takes. No digit splicing.
  `radio-assets.json` pins all bytes/audit identities; other radio units are
  reused. This audit checks content, not a subjective listening approval.

## Rebuild and check

Normal checkout/build needs Node and the usual pinned assets, no Python/network:

```sh
node ops/compile-hongkong-layouts.mjs
node ops/build-hongkong-ground.mjs
node ops/check-hongkong-data.mjs
npm --prefix game run test:hongkong
npm --prefix game run test:flight
npm --prefix game run build
npm --prefix game run test:sites
```

For authoring only, install Pillow, numpy, scipy, shapely >=2.1, osmium and
rasterio in an isolated Python environment. Run the authoring commands in one
`node ops/qa/run.mjs run -- sh -ec '…'` batch. The raw source cache is stored
in that batch under `hongkong/sources`. `fetch-hongkong-data.py` acquires the public raster inputs;
`build-hongkong-scenery.py` writes semantic inputs from them and the digitized
survey notes, refusing to overwrite changed baseline bytes without the explicit
`--new-baseline` authoring flag. `--update-modern` changes the modern patch/source lock while retaining the immutable historical baseline. It is **not** a way to move an existing version
in a release: substantive baseline changes require a new ID and revalidation.
This describes the original authoring process. Changes to the ordinary
airport now require a new survey lock and edition.

`ops/check-hongkong-ui.mjs` uses the real menu and keyboard/pointer input, records
layout requests, progress, cache recovery and GPU statistics in its QA batch.
It accepts an internal static-build URL and `PILOT_CDP_URL`. Backend owns the
user-facing deployment; this task does not publish to an acceptance site.

`ops/check-hongkong-flight-ui.mjs <static-url> <practice-id>` observes read-only
frame snapshots and sends trusted CDP keyboard and pointer events. It uses AP1
for the approach through the actual keyboard, then manual controls below the
simulator's 200 ft AP limit. It never assigns motion, contact or assessment state.
Input events are queued in wire order: waiting separately for software GPU input
acknowledgements held stale controls for several simulated seconds in initial
QA attempts. Flight input checks use 844 × 520 at DPR 0.5 with real rendering;
the separate performance/era-switch check uses 1280 × 800 at DPR 1.

The frozen budgets are in `ops/assets/hongkong/budgets.json`. On 12 December
2026, the same local static build and Chromium/SwiftShader viewport measured:

| Menu-selected scene | Ready | Draw calls |
| --- | --- | --- |
| HKG modern, HK IndexedDB entries and browser HTTP cache cleared | 12.2 s | 143 |
| HKG 2010, first visit after the same clear | 12.8 s | 131 |
| HKG modern, persistent model revisit | 12.8 s | 139 |
| Kansai, city entries and browser HTTP cache cleared | 44.0 s | 233 |
| Changi, first city cache visit after the same clear | 44.9 s | 259 |

Both HK layouts used about 30 MiB of estimated city GPU storage and less than
2 MiB of selected scenery source files. Measurements include the integrated default-branch contact/navigation changes.
Ten modern building groups restored in the measured revisit; visible group
counts depend on the selected frame and spatial LOD. These final measurements
run serially after the heavy regression and builds. The comparison uses the same menu, rendering, device and
viewport; coverage differs: HK models the airport and approach terrain, whereas
the two reference packs also model their large surrounding cities. These are
local QA measurements, not network-wide or hardware-independent promises.
The source notes above remain the precision limits: simulated centre-line
errors do not imply centimetre survey accuracy.

Synthetic holding CG anchors include a five-metre nose-clearance margin beyond
the existing protected strip; they are simulator estimates along the source
taxiway, not published holding positions. Every direction is physically held
through the permission wait to cover tyre/suspension settling. The release graph
compiles the ground routes after the two snapshots, before checks and bundling.

The dated integration and browser evidence, including exact artifact identities,
actual flight controls, permitted route cuts and measured errors, is summarized
in [the verification record](../../../../docs/HONGKONG-VERIFICATION.md).

The route input checker brakes to a stop before native throttle adjustments.
`PILOT_FULL_ARRIVAL=1` disables its arrival-taxi cut for a separate complete
physical taxi/parking check. The ordinary labelled cut moves directly to the
stand and is recorded as a cut, not manual parking evidence.
# Revision 2

Revision 2 introduced `modern-v2` and `2010-v2`. Airport,
mission and achievement keys are unchanged. The four full snapshots remain
available; old recorded v1 identities resolve to separate legacy airport frames,
including their original terrain, ground graphs and navigation. Unknown hashes
are rejected. Runtime never applies the modern source patch to a historic scene.

The revision source is `base-2010-v2.json` plus the exact-base-hash-bound
`modern-v2.patch.json`. `source-lock.json.revisions.v2` pins all four numerical
HGT inputs and both source revisions. Acquisition and revision authoring are
performed by `ops/revise-hongkong-v2.py`; ordinary builds are offline. Draft
replacement requires the explicit `--replace-unpublished-draft` option. A
published revision must be retained and superseded with a new version.

V2 replaces the old zoom-10 colour-encoded Terrarium sample with pinned Skadi
HGT numerical elevations. [Skadi format and vertical datum](https://github.com/tilezen/joerd/blob/master/docs/formats.md#skadi)
are WGS84 geographic coordinates, big-endian signed metre samples and EGM96
geoid heights. Hong Kong terrain is primarily SRTM-era; the upstream composite
and void filling do not supply a per-pixel survey-date certificate. No exact
HKPD-to-EGM96 transformation or engineering-grade accuracy is claimed. Airport
grading, dated lowland coasts and reclamation continue to be edition-specific.

The [Lands Department 5 m DTM](https://www.landsd.gov.hk/en/spatial-data/open-data/kf_dtm.html)
was evaluated but not installed: its January/February 2014 and January 2015
photography, HK1980 grid and HKPD height datum require temporal/datum treatment.
Its engineering surfaces cannot simply be inserted into 2010. V2's regional
field samples native ~30 m HGT at approximately 150 m; fixed 125 m triangles
provide full 60 km coverage. The complete accepted mesh stays present, avoiding
terrain holes while building facade detail uses distance culling. This revision
does not implement a quadtree terrain LOD hierarchy.

The historical ocean classification retains its dated Landsat lowland shoreline.
An independent intersection of numerical uplands (>60 m) and OSM natural-island
interiors vetoes false ocean outside the actual airport island. The modern
edition additionally restores the complete pinned OSM Lantau polygon: v1's
rectangular airport-island replacement had erased part of its northern slopes.
That modern coastal restoration is never applied to historical lowlands. Corrected texture pixels
come from the same dated original Landsat bands. Historical core building
footprints explicitly marked as estimates use separate reference provenance;
they are not a claim of a recovered surveyed 2010 building plan.

[HKIE's T1 project description](https://hkie.org.hk/ea/en/project/9) supplies the
wing-like wave roof and west-branch design reference. Roof rise, eaves, glass
colour, facade frames and airbridge section dimensions are visual estimates,
not as-built drawings. Rendering and collision use the same convex roof, tower,
deck and bridge parts. Elevated bridge undersides preserve clearance. Published
tower maximum AMSL heights are retained on the tiered cabs. The versioned
`building-inventory-v2.json` records each object and its references/estimates.

[AAHK's 15 January 2010 opening record](https://www.hongkongairport.com/en/media-centre/press-release/2010/pr_983)
confirms the North Satellite Concourse and permanent SkyPier, soft-opened in
December 2009. Both are now present in 2010. The satellite's ten bridge-served
stands are represented by estimated fixed airbridge stubs. Individual T1
bridges remain incomplete; N24 has an estimated retracted fixed section.
Modern fixed bridge paths use pinned OSM; moving bridge hoses are excluded.
The November 2022 Sky Bridge, midfield concourse, new north tower, expanded T2,
third runway and north reclamation remain absent from the historical edition.

The numerical terrain uses HKT2 indexed, delta-packed centimetre geometry;
HKT1 remains readable for v1. Coastal edges are extruded down to the water
plane from the accepted fixed mesh; this closes the visible underside of coastal
cliffs without changing the selected water mask or contact field. Outer coverage
edges are not extruded. Geometry hashes, layout revision and the
`hk-architecture/2.4.0` cache key prevent restoration of old block models.
Unchanged imagery/DEM assets are content-hashed. Source, expanded snapshot,
retained archive and selected runtime sizes are reported separately in the
verification record; the 2 MiB scenery metric does not hide the application
bundle or represent total application traffic.

The `/hongkong-review.html` build entry uses actual runtime source and loaders,
fixed geographic camera presets and the ordinary game's 30 km far plane,
normal/unlit/wireframe terrain views and
original-resolution PNG export. Backend owns its publication with the normal
site. Browser evidence and final acceptance status belong in
`docs/hongkong/verification-v2.json`; the v1 results below are retained as prior
revision evidence, not v2 acceptance.

V2 corrects the historical N24 simulator heading and apron join: the published
nosewheel coordinate is unchanged, while the estimated stand axis now faces
the recovered east-hall facade rather than running alongside it. V1 had placed
a wing inside the terminal even though its ground-motion exemptions hid the
contact. Stationary-envelope tests now run before those exemptions. The fixed
airbridge section stays retracted beside the nose; no moving hose encloses the
aircraft. These apron dimensions remain simulator estimates, not surveyed data.

The final v2 NoData audit found a separate regional defect: the selected Landsat
path/row leaves part of the southern sea and remote land outside its swath.
Zero DN had become black textured, collidable terrain. Missing RGB is now
explicitly excluded from satellite interpretation. At missing pixels only,
pre-event HGT at or below 2 m outside independently mapped natural islands may
extend a connected dated sea component. The accepted polygons drive both water
contact and removal of terrain faces. Missing-image land retains its HGT shape
and uses a height-dependent neutral vegetation albedo, an estimated backdrop,
not invented satellite imagery. Counts are in source-lock.json shoreDiagnostics.
The southern offshore regression controls are checked in all ten runway frames.

## V2 and modern v3 airside bridge inventory (architecture 2.5.1)

[Bridge revisions](hongkong-bridge-revisions.json) is keyed by the exact layout
and source feature ID. Modern v3 shares all 139 referenced v2 features unchanged,
so both use the modern v2 revisions. The archived gallery retains its v2 identity. Coordinates are WGS84 longitude, latitude. Use the matching
snapshot's geometry for the full perimeter or the two axis ends. A door marks the
facade station (default first axis point), posts run towards the aircraft, and
the final post is inset from the fixed end. Gate references are source labels or
nearby ranges, not assigned parking stops. The simulator stop is still N24.
These OSM-derived data carry the same ODbL attribution as the modern snapshot.

* Rechecked all 133 modern IDs against the locked Geofabrik PBF (SHA-256
  ad930aab820db08dcc7333eb398f9c29c011caed6031e30344565c3489cfd4ad).
  The 76 rings have man_made=bridge, bridge=covered and bridge:movable=no.
  Extrude their exact concave plans once. The 57 lines are highway=footway,
  covered=yes, transparent=yes. Of these, 55 track an area to within about
  a metre, allowing up to 2 m of unmatched path. Gate 10 (772098429) has
  about 32 m beyond 1113030477 with no corroborating fixed footprint; omit
  this extension. Gate 71 (772098540) has no matching area. Its covered axis
  is modelled at an estimated 3.4 m width. No movable hoses are inferred.
  1113030432 and 1113030485 have no unambiguous gate number.
* The five T1 concourse outlines (1256042186–90) are almost entirely inside
  772085062 (the largest residual is about 12 square metres). Preserve partOf,
  one continuous roof and one facade. The satellite and midfield use 155502514
  and 393009711. Continuous wall panels follow source edges independently of
  tiny clipped roof triangles. Metal sills, glass bands, mullions, portals,
  bearing caps and 1.25 m posts are visual estimates. Post stations are spaced
  roughly every 15–24 m along paired sides, shifted inside bends and tips.
* [AAHK, December 2009](https://www.hongkongairport.com/en/media-centre/press-release/2009/pr_981)
  and [January 2010](https://www.hongkongairport.com/en/media-centre/press-release/2010/pr_983)
  establish the ten bridge stands (501–510), bus transfer and SkyPier.
  Keep ten estimated stubs without claiming an individual gate mapping.
  The coarse historical T1 north wing enclosed east-side stubs. The estimated
  inner edge now steps back about 95 m north of the east hall while retaining
  the outer edge and the N24 hall. The N24 source starts about 3 m **inside**
  the hall; place its portal on the wall. Historical T1 stubs beyond N24 remain
  undocumented and are not copied from modern OSM.
* [AAHK, November 2022](https://www.hongkongairport.com/en/media-centre/press-release/2022/pr_1616)
  confirms the glazed T1–T1S link, 200 × 20 m nominal dimensions and 28 m
  clearance. Use the full 765431137 outline including the angled satellite
  approach, not just the main span. The estimated bearings are roughly 200 m
  apart under the 20–21 m wide main section. The deck underside is referenced
  to the B7 pavement (155458384). Tower, pier and framing sizes and stations
  are estimates. The 80 × 25 m clearance check is a conservative cross-section
  over the crossing, not approval of A380 operations at N24.

On an internal static QA build, run the following individually with PILOT_CDP_URL
and the local test URL. The review page also exposes all twelve low views in
both eras; modern gate names identify comparison locations in 2010.

```sh
node ops/check-hongkong-scenery-ui.mjs "$url" --bridges
node ops/check-hongkong-flight-ui.mjs "$url" hongkong-takeoff --taxi-sample
node ops/check-hongkong-ui.mjs "$url" --cx780
```

## Modern v3 — Hong Kong Link Road and Hong Kong Port

Archive recordings may select `vhhh/modern-v3`. CX780 remains on `vhhh/2010-v2`
and historical 07L. Recordings tagged with modern v2 use `hongkong-legacy-v2`
and its own ground routes. No modern scenery supplement is applied to 2010.

* [Highways Department alignment](https://www.hyd.gov.hk/en/our_projects/road_projects/hzmb_projects/6787th/index.html)
  and [section lengths](https://www.hyd.gov.hk/en/information_corner/hyd_factsheets/doc/e_HZMB%20.pdf)
  distinguish the 9.4 km viaduct, 1 km Scenic Hill tunnel and 1.6 km east-coast
  road. The dual carriageways, bridge tags, tunnel endpoints and port roads
  are WGS84 way coordinates from the locked Geofabrik HK extract, © OpenStreetMap
  contributors, ODbL 1.0. Building outlines come from the same v2 database.
  The [port facilities](https://www.hzmb.gov.hk/en/hkbcf.html) guide the
  wave profile of way 536254041 and clearance canopy modelling.
* [CAD VHHH AD 2.23.5, amendment 12/26](https://www.ais.gov.hk/eaip_20261126/2026-11-26-000000/pdf/VH-amdt.pdf#page=66)
  identifies artificial island A at 22°16′57″N 113°50′31″E. The short approach
  outside the HK extract, portal offset and rounded outline within the Landsat
  footprint are estimates. The submerged main crossing west of A and the
  buried Scenic Hill alignment have no exposed spans or tunnel interiors.
* The locked v2 sea polygon contains three disconnected strips of classified
  land directly below the sea viaduct (holes 187, 191, 194). V3 restores water
  there and refines island A (hole 195). Estimated grading in metres AMSL
  covers island A (5), the port and east road (6) and the west portal cut (18).
  Grade the 125 m grid before vector clipping so shoreline triangles and contact
  use the same elevations. Deck profiles (approximately 5–28 m AMSL), widths,
  portal and roof heights, ramp grades, 75 m typical pier pitch and the exact
  station of the 180 m Sha Lo Wan span are visual estimates. The renderer
  and obstacle index share the same convex parts in the selected runway frame.

Run `python ops/extract-hongkong-link.py PATH_TO_PINNED_PBF` with osmium 4.4.0
to reproduce the supplement. The compiler checks the parent semantic hash and
supplement SHA-256 in `source-lock.json.revisions.v3`. The published v3 mesh and manifest are frozen for recordings.
The public v3 airport.json includes the derived roads and controls.

Use the seven link views or the two 07R camera passes in hongkong-review.html.
These are exterior scenery inspections independent of the aircraft simulation.
The same geographic views are available in 2010. For CDP captures pass the
local site URL followed by `--link` to ops/check-hongkong-scenery-ui.mjs.

## Tung Chung and south apron supplement (2010 v2 and modern v2/v3)

Run `python ops/build-hongkong-neighborhoods.py <path-to-hong-kong.osm.pbf>`
from the repository root with the Hong Kong authoring dependencies. The script
checks the Geofabrik digest in `source-lock.json`. The separate
`neighborhoodReferences` records in that lock identify the dated material
used for manual transcription. The self-hosted vector database is
`game/src/airports/data/hongkong-neighborhoods.json`. Each layout entry has
a SHA-256 over its sorted-key Python JSON feature list. The layout ID selects
the era. Modern v3 inherits the modern v2 supplement and uses its own
manifest hash for cache isolation. Coordinates are WGS84 longitude and latitude, dimensions are metres.
The supplement is compiled into the app for synchronous terrain, contact and
camera queries. It does not rewrite old airport manifests, change runway
frames or affect retained v1 scenes. The standalone airport.json files cover
the base layouts only. The supplemental database travels in the JS bundle.

### Evidence and estimates

* Modern input is © OpenStreetMap contributors, ODbL 1.0, the same locked
  Geofabrik edition as the main layout. 180 town and 13 island solids include
  seven replacement halls keyed by their original IDs. Areas include assembled
  relations and inner rings. The large AFFC warehouse and upper office use
  parts 16476110 and 16476112 in place of the combined ten-storey envelope.
  Citygate separates the podium and office tower. Tower centres, storey tags
  and the Tung Chung rail and cable-car stations come from the extract.
  Estate group names are geographic labels. The
  [Airport Authority cargo inventory](https://www.hongkongairport.com/en/the-airport/air-cargo/infrastructure-facilities.page)
  confirms the operators and scale. Its land areas include yards and are
  larger than the roof polygons. The seven hall heights are visual estimates
  allowing for warehouse clearances. Elsewhere tagged metres take priority,
  then storeys at 3 m for flats, 3.7 m for offices, 6 m for cargo and 4 m
  otherwise. Missing values use 12 m for stations, 16 m for malls and 9 m
  otherwise. Upper volumes extend into their supporting podium. No interior
  passages, suspended bridges between warehouses or individual flats are modeled.
* The independent **13 April 2010** list uses
  [HKBCF and HKLR EIA section 5](https://www.epd.gov.hk/eia/files/applications/en/pp_183/eia_1736/progress/action_2525/pdf/Section%205%20%28Air%29/Section%205%20%28group%29.pdf)
  figure 5.1c for grouping, orientation and spacing. Its ASR table supplies
  approximate storeys for A1–A38 (north shore), A41–43 and A54–58
  (Citygate, Fu Tung and Tung Chung Crescent), A70–78 (airline and catering).
  Intervening heights, station halls and cargo clearances are estimates.
  Numbers after a slash are inventory ordinals. The script records positions
  in the figure's pixel grid, registered approximately at 1.26 m per pixel.
  Cross-shaped towers and rectangular sheds abstract the printed plan.
  Allow tens of metres of error, especially on the edges. Neither a surveyed
  building layer nor an exact-day vertical aerial mosaic was available.
  [Tung Chung overlook, 3 March 2007](https://commons.wikimedia.org/wiki/File:Tung_Chung_overlook.jpg)
  and [Skyrail, 2 October 2009](https://commons.wikimedia.org/wiki/File:20091002_Hong_Kong_Ngong_Ping_360_Skyrail_6420.jpg)
  give elevated oblique checks of the skyline and airport angle station.
  The dated Landsat mask constrains the shore. Photographs and report artwork
  are not redistributed. No east reclamation towers or Citygate Phase 2 enter
  the 37 town and 13 island solids. The
  [2010 interim report](https://www.cathaypacific.com/content/dam/cx/about-us/investor-relations/interim-annual-reports/en/2010_interim-report_en.pdf)
  records a March restart, and the [operator chronology](https://www.cathaycargoterminal.com/en-us/About-Us/Milestones)
  places topping out in 2011 and opening in 2013. Only a nominal 0.6 m works
  pad represents construction. April staging, cranes, minor buildings and
  historical AFFC details remain uncertain.

### Ground and loading

Sample all ring vertices and intervening edges at most 12 m apart against
the selected layout’s sea mask and terrain. Reject wet outlines. Seat the bottom
0.25 m below the lowest sample and reference height to the highest. This
prevents an exposed underside on the sloping DEM but can increase downhill
wall height substantially (about 24 m at Fu Tung Plaza). The same base, roof,
outer loop and holes drive distant indexed prisms, near flat-shaded extrusions,
swept contact and camera rays. Window patterns, tints and roof finishes are
procedural. Ordinary unpartitioned airport buildings join the new 1.5 km
cells. Detailed terminal solids keep the existing architecture loader.
Enter near detail at 2.6 km from a cell centre and retain to 3.2 km within
the six nearest cells. A single lazy JS module builds textured bodies locally.
Far and near cells swap atomically in one shared terminal and block batch. The spatial cache is scene-local and
is released on disposal. Both the building index and persistent core cache
include the era's supplemental digest.

Use `PILOT_HK_NEIGHBORHOODS=1` with check-hongkong-scenery-ui.mjs for gate,
taxi, town, cargo, climb and west views in both editions. The flight check
accepts `PILOT_HK_SEGMENT=taxi` or `departure` with hongkong-takeoff, or
`approach` with hongkong-landing. Departure uses the ordinary skip-to-hold
button. Taxi separately requires actual travel and rejects a skipped taxi.

**Targeted measurement, 14 December 2026.** Local static Vite output,
Chromium 158 with software WebGL, game exterior 1280 × 800 at DPR 1.
Cold selections and 60 running frames per warm selection were measured
separately. `PILOT_HK_RETURN=1` runs the warm transition in
`ops/check-hongkong-ui.mjs` with the modern briefing, CX780, then modern
takeoff. The airport loading budget starts at selection inside the application.

| Layout | Cold selection | Download + hash | Decode + model | Manifest assets | Estimated GPU at selection | Peak calls on return |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Modern | 9.94 s | 92 ms | 1.95 s | 1,940,309 B | 37.6 MiB | 144 |
| April 2010 | 8.13 s | 94 ms | 1.76 s | 1,757,130 B | 31.9 MiB | 67 |

The initial game through modern selection recorded 62,561,641 B of script
bodies plus 1,119 B for the lazy near module (uncompressed local server,
including repeated script requests). These use Resource Timing body sizes.
They exclude non-script media and are separate from the selected manifest
totals. Switching cell geometry uses local generation with no per-cell
network request. Software rendering averaged 1.92 s/frame modern and
1.15 s/frame historical. These timings limit interactive testing here.
The call budget alone does not establish smooth hardware performance.

### Modern apron acceptance (architecture 2.6.0)

Modern v3 and v4 opt into the apron pass. T1 and its fork remain a single
`way/772085062` shell. The north satellite is `way/155502514`. The baseline
has 9,601 and 679 convex parts respectively in the 07R frame. Door coordinates
and posts come from the retained modern-v2 bridge revisions. Sky Bridge
`way/765431137` still measures its 28 m underside from the B7 crossing.
The rooflights are flush subdivisions of the existing sloped top faces.
Window spacing, panel finishes, dimensions and placement of service equipment,
canopies, markings and joints are estimates. Service numbers 24, 61 and 18
identify source bridge bays. They do not create new selectable parking stands.

| Fixed view | Acceptance checks |
| --- | --- |
| `modern-n24` | Sightline along the retracted bridge, 24 sign, canopy supports, power unit, shutter, safety rails, service boundary and slab joints. Preserve the N24 guide. |
| `modern-fork` | Continuous transoms, corner caps and rooflight bands. Check for open seams at the re-entrant corners. |
| `modern-door18` | Keep the return at 18 connected. Leave space between 18 and 17 and put the canopy beyond 17. |
| `modern-b7` | Retain open pavement below the bridge, visible bearings and end supports. Verify clearance separately with swept probes. |
| Pudong 108 and adjacent taxi lane | Compare the original Shanghai terminal's three horizontal rails, 12 m primary rib spacing and corner silhouette at apron height. Hong Kong adds intermediate fins and a darker floor band. |

The current gallery links to `assets/hongkong-apron-reference/index.html`.
The separate reference manifest records the 2.5.1 baseline with the new
camera list and two in-game Pudong terminal views. The baseline and live Hong
Kong PNGs use the same 1280 × 960 viewport, 42° camera and review lighting.
Pudong uses the airport geometry and ground layers alone, without the distant
city. The gallery check verifies the reference PNG hashes and paired cameras.

For focused browser checks on a local, offline static **game** build, use
`PILOT_HK_COLD=1 node ops/check-hongkong-ui.mjs http://127.0.0.1:18941/ --stand`
for two 60-frame samples with a reload, then
`node ops/check-hongkong-flight-ui.mjs http://127.0.0.1:18941/ hongkong-takeoff --taxi-bend`.
The normal N24 departure handoff is automatic. The pilot drives from the
handoff through the first B7 bend without using Skip Taxi. Run
`2662f00e-3369-4c66-bc95-4eee9ef2e60f` recorded 411.42 m net displacement,
45.32° heading change and 1.62 m maximum sampled centreline deviation,
without contact. This covers the first bend only.

#### Measured comparison

Chrome 159 with SwiftShader, exterior view at 1280 × 800, DPR 1. Each
row includes 60 playing frames after the airport became ready. The cold
selection budget is 60 s. The source budget is 2 MiB, the city GPU estimate
budget is 64 MiB and the running draw-call limit is below 150.

| Generator and cache | Ready (s) | Restored tiles | City MiB at end | Calls | Frame p50 / p95 (ms) |
| --- | ---: | ---: | ---: | --- | --- |
| 2.5.1 cold | 27.30 | 0 | 47.79 | 130–140 | 2333 / 3367 |
| 2.5.1 warm | 49.42 | 4 | 47.79 | 130–140 | 2117 / 4067 |
| 2.6.0 cold | 27.71 | 0 | 55.24 | 131–141 | 2217 / 2483 |
| 2.6.0 warm | 32.25 | 4 | 55.24 | 131–141 | 2233 / 2367 |

Both versions use 1,938,469 source bytes. GPU bytes are the loader's estimate.
Software rendering and concurrent build work during the baseline limit the
timing comparison. These numbers do not establish hardware frame rates or
a speedup. QA runs were `392ff304-0ff2-4c91-9da3-1cb85929a861` and
`84d701c6-740e-435e-995b-dbd14b84f900`, respectively.

### Refreshing the Hong Kong review gallery

Run from the repository root with the project Node version. Install with
`npm --prefix game ci` and populate the locked asset cache once with
`npm --prefix game run assets:pull`. If the shared cache is read-only, set
`export PILOT_ASSET_CACHE="$PWD/qa/assets-cache"` before asset preparation
and keep it set for the build. Some production metadata generators write
through materialized asset links.

The review build verifies the offline
cache, compiles layouts and ground routes, then builds only the Vite review
entry and copies the local Hong Kong city resources into an isolated directory.
It can run while the published gallery is missing or stale.

In one terminal run

```sh
npm --prefix game run review:hongkong
python3 -m http.server 18943 --bind 127.0.0.1 --directory qa/hongkong-review
```

Start a dedicated WebGL-capable Chromium in a second terminal.

```sh
chromium --headless --enable-unsafe-swiftshader --remote-debugging-port=19333 \
  --user-data-dir="$PWD/qa/hongkong-chromium" about:blank
```

In a third terminal run the capture. Use the final directory name printed
after `QA batch` as the run ID. If using another CDP port, set
`PILOT_CDP_URL` to its loopback origin.

```sh
unset PILOT_HK_NEIGHBORHOODS
node ops/check-hongkong-scenery-ui.mjs http://127.0.0.1:18943/
read -r -p 'Completed QA run ID: ' RUN_ID
node ops/build-hongkong-gallery.mjs "$RUN_ID"
node ops/check-hongkong-gallery.mjs
npm --prefix game run build
```

Stop the two local processes after capture. The generator accepts completed
`hongkong/gallery` batches in this checkout. Bridge, link and neighborhood
runs use separate directories. The shared view list in
`hongkong-review-views.js` includes the modern v4 and 2010 v2 pairs, terrain
diagnostics and two v1 terminal comparisons. The CDP viewport is 1280 × 960
at scale 1. The loader settles building tiles and nearby detail before capture.

The manifest records the QA batch's Git base, capture time, browser, camera
and per-image SHA-256. The scene fingerprint includes working-tree changes
to rendering code, fixed views, layouts, bridge revisions, buildings and
terrain resources. Rebuild the review entry and recapture after changing
those inputs. Documentation and gallery edits alone allow reuse of the
same batch. Replaying one batch reproduces the manifest and original PNGs.
Different GPUs and browsers may produce different pixels.

The generator stages and checks the entire set before replacing
`public/assets/hongkong-review-current/`. For missing current files rerun the
generator with the matching batch. The v2 archive keeps its pinned manifest
and original images. Restore damaged archive files from version control.
The standalone check also runs before Vite in the normal build.

## Modern approach region v1

The region overlays the frozen modern v3 layout. Its own manifest in
`hongkong-region.json` binds it to the v3 semantic hash. Existing save IDs,
runway frames and imagery hashes are unchanged. The region is never selected
for CX780, v1, or v2. A v3 recording loads its pinned archive. Revision 4 independently locks
the same cell data in `ops/assets/airports/hkg/region.json`.

Rebuild with `python ops/build-hongkong-region.py path/to/hong-kong.osm.pbf`
(osmium and Shapely 2), then `node ops/compile-hongkong-layouts.mjs`.
Geofabrik Hong Kong, downloaded 2026-12-12, © OpenStreetMap contributors,
ODbL 1.0. The 2026-12-11 archive matches the source lock
`ad930aab820db08dcc7333eb398f9c29c011caed6031e30344565c3489cfd4ad`.
The compiler verifies each gzip stream before publishing to the self-hosted
`assets/cities/hongkong/region/v1/` prefix. Sources and derived records are
available in the repository. The archive hash is checked before extraction.

Coverage spans 113.865–113.996 E, 22.267–22.332 N. Coordinates are integer
microdegrees relative to 113.9 E, 22.3 N. West final crosses open sea, the
link viaduct and Sha Lo Wan. The southern strip covers cargo halls, airport
services, the channel, Tung Chung station, housing estates and foothill
villages. East final crosses the port approaches. The existing calibrated
link, portals, terminal and 193 district objects take precedence. The builder
excludes their source IDs and rejects overlapping footprints above 25% of
the smaller area. Sparse hillside settlements, construction and open water
are intentional. The 31 clipped OSM coast ways have 96.56% of their length
within 0.00056 degrees of the v3 mask. With 30 m Landsat pixels from
2026-02-02, the residual differences alone do not establish a shore error.
This edition retains the same mask, skirts and ground contact surface.

The 65,937-byte core contains 737 additional footprints including courtyards,
913 principal road or rail sections and 282 bridge sections. Height uses
237 level counts at 3.2 m per storey and 500 defaults (14 m industrial,
9 m otherwise). Deck rise of 6.5 m per layer, 12% approach ramps, widths,
1.25 m deck depth and 56 m support spacing are approximations. Buried
sections have no above-ground solids. Only the authored link has detailed
tunnel mouths. Projected bridge parts and building rings feed both rendering
and a prepared 200 m obstacle index, installed on world activation and
removed only by its owner. Ground paint has no collision thickness.

Near facades reuse the six-cell district renderer. Secondary roads and 44
paved parking or yard areas occupy 35 detail files totalling 63,636 bytes.
Parking polygons indicate paved extents, not surveyed container stacks.
Shared clipped endpoints meet on a 0.014° × 0.013° grid. Three workers
fetch verified blocks, keeping at most ten around the camera. The initial
approach camera can be over 20 km away, so readiness includes the opening
airport shot. Detail eviction never removes a solid. Including every detail
file once gives 2,068,042 bytes with v3, before HTTP overhead and app JS.

Open `hongkong-review.html?shot=town`. Each of the seven labelled regional
views links to a frozen WebP from 3701561 (architecture 2.4.0, 42° FOV,
camera records in `assets/hongkong-3701561/cameras.json`). The live v3
comparison disables just this region, retaining newer airbridge revisions.
The Shanghai entries run their own scenery loaders at 505 m AMSL. The standalone review build includes the local Shanghai asset mirror. Run `ops/check-hongkong-scenery-ui.mjs
<url> --region` and `ops/check-hongkong-region-ui.mjs <3701561-url> <url>`
with a dedicated test browser. The latter clears that browser's HTTP cache
and test-origin IndexedDB, samples the moving introduction and the first
eight airborne frames, and records transfers separately from logical size.

### Regional acceptance sample, 2026-12-15

Two static local builds, Chrome 158 software WebGL, 844 × 520 CSS pixels at
device scale 0.5, actual runway selector and exterior camera. Ready measures
selection through enabled Start. First frame measures navigation through
the first sampled animation frame after Start, including menu interaction.
City preparation includes opening detail, measured separately in the next
column. GPU is the loader estimate. Transfer uses Resource Timing
`transferSize` for JS, detail blocks and all subresources, respectively.
The local server used no HTTP body compression. The 2 MiB budget covers
selected scenery files, excluding the application. A warm load can still
transfer headers and uncached radio or aircraft media.

| Direction | Scene | Cache | Ready s | First frame s | City preparation s | Detail s | P50 / P95 ms | Peak draws | GPU MiB | JS / detail / total transfer B |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---|
| 07R | 3701561 | cold | 24.46 | 33.72 | 13.29 | — | 1083 / 2033 | 70 | 41.0 | 67111957 / 0 / 82127223 |
| 07R | 3701561 | warm | 33.73 | 42.59 | 14.34 | — | 1150 / 2967 | 70 | 41.0 | 1800 / 0 / 3700772 |
| 25L | 3701561 | cold | 28.91 | 35.11 | 13.70 | — | 1083 / 1750 | 70 | 41.4 | 67111957 / 0 / 79753017 |
| 25L | 3701561 | warm | 41.49 | 52.81 | 14.35 | — | 1033 / 1750 | 70 | 41.4 | 900 / 0 / 5604542 |
| 07R | region | cold | 28.05 | 47.15 | 8.67 | 3.59 | 1683 / 3117 | 71 | 49.6 | 67151136 / 18301 / 82132608 |
| 07R | region | warm | 25.50 | 45.80 | 7.22 | 3.82 | 1600 / 2733 | 71 | 49.6 | 1800 / 0 / 3892512 |
| 25L | region | cold | 36.89 | 59.06 | 10.37 | 5.04 | 1633 / 2950 | 71 | 50.4 | 67151136 / 33492 / 79903097 |
| 25L | region | warm | 32.06 | 54.63 | 5.48 | 2.27 | 1050 / 2117 | 71 | 50.4 | 1800 / 0 / 5476488 |

All four region runs had 8 of 8 requested detail blocks by the first
sample. The moving presentation changes the desired set and then cuts
to the airborne aircraft about 22 km away, evicting local detail. The
aircraft advanced 1.38–1.76 km in those short samples. Additional requests
can be cancelled on that cut. The Tung Chung fixed view settled with
10 of 10 blocks. No detail payload transferred on the warm passes.
Frame times are high and cold starts were slower than the old build.
Software rasterization and concurrent QA workloads varied between
samples. These are single observations, unsuitable for predicting
hardware frame rates or attributing timing differences to one change.

At the west end, keep open water around the link and its offshore island.
The shorter parallel spans near Sha Lo Wan have separate OSM private
service ways (e.g. 782395174). At the east end, the ramps on the port
island and the bridge across the channel are visible together. The
southern view connects tank farms, cargo aprons and the Tung Chung
residential frontage. The mainland horizon and hill settlements remain
less dense than the Shanghai examples. No towers were extrapolated into
water, construction sites or the mountain interior to match Shanghai.
