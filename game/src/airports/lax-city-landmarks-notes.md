# Los Angeles city landmark geometry

`lax-city-landmarks.js` contains original recognition meshes for the formal
game's LAX city scenery. It does not include any commercial aircraft/airport
model, downloaded architectural mesh, venue logo, brand texture or reference
photograph. The original mesh-generating code is covered by the repository's
MIT License. Geographic data retain their separately documented OSM/ODbL
provenance in the city source pack.

## Sources and level of detail

The input city pack supplies source IDs, geographic footprints, anchors and
height metadata. The renderer uses the minimum-area oriented rectangle of each
source footprint to align a landmark in the airport's true-heading local frame.
Generic skyline shafts follow the source building polygon. Exact wall bays,
structural sections, colours, curved roof sections and mechanical subdivisions
are visual estimates, not surveyed construction drawings.

- **SoFi Stadium:** the broad, sweeping canopy, visible lower concourse, roof
  grid and white supports follow the architectural form shown by
  [HKS, the project's architect](https://www.hksinc.com/what-we-do/projects/sofi-stadium/).
  HKS describes an ETFE roof with fritting, a sunken bowl and three covered
  venues. The game uses an opaque, softly tinted roof material to suggest
  translucent/fritted ETFE without the overdraw and sorting cost of multiple
  transparent roof/bowl layers. Panel seams are one low-contrast line mesh.
  This is a recognisable exterior, not an interior seat-by-seat stadium model.
  The visible bowl/field is a compact symbolic estimate; the shared physical
  terrain is not excavated to reproduce the real below-grade interior.
- **Kia Forum:** the restored red exterior and white colonnade follow the
  [restoration coating supplier's project report](https://tnemec.com/projects/forum-renovation/).
  That report documents the Forum Red finish and 72 precast columns. The game
  reproduces the circular mass, red wall/perimeter, white entablature and 72
  inexpensive column boxes. The genuine NAIP 2022 aerial crop in the city data
  workflow shows a very light grey/white roof; the main roof surface follows
  that aerial reference rather than misapplying the facade's Forum Red to the
  whole roof. The source building's reported height is used; the roof cap is
  included inside that height.
- **Downtown skyline:** actual source positions and tagged heights control the
  collection. Wilshire Grand's asymmetric sail and spire follow the
  [building's official description](https://wilshiregrandcenter.com/).
  Its architectural top is included in its input height, rather than adding
  another spire above that value. U.S. Bank Tower has a faceted shaft and
  progressively stepped crown. Other towers retain their source footprint,
  height and a small simplified roof cap. Their skyline grouping is neither
  enlarged nor moved nearer the flight path for visibility.

No historical entrance pylon ring is added. LAWA's
[15 January 2026 removal announcement](https://www.lawa.org/news-releases/2026/lax-bids-farewell-to-iconic-pylons-to-make-way-for-major-roadway-improvements)
places that old installation outside the current city snapshot's assumptions.

## Griffith Observatory

The LAX loader adds the observatory separately from the compact stadium and
tower pack. The footprint is OSM way 422130705 in the regional 2026-11-14
snapshot. Its wing axis midpoint is approximately 34.11837 N, 118.30037 W.
The main dome is 29 m south and the two telescope domes are 29.25 m east
and west of that midpoint. These are estimates from the footprint and the
[USDA NAIP tile ca_m_3411862_ne_11_060_20220511](https://planetarycomputer.microsoft.com/api/stac/v1/collections/naip/items/ca_m_3411862_ne_11_060_20220511)
captured on 11 May 2022. No external imagery is fetched during play.

- [Official dimensions](https://griffithobservatory.lacity.gov/about/fun-facts/)
  give 236 by 176 ft wall to wall, excluding the 10 ft side ramps. The
  principal axes are cardinal. Crown heights above the lawn are 77 ft
  (23.4696 m) and 55 ft (16.764 m). Shell curvature, patina, shutter rails,
  entrance and bay details are visual estimates.
- The [visitor plan](https://griffithobservatory.lacity.gov/wp-content/uploads/2021/03/GOMap_03112021.pdf)
  and [terrace photographs](https://griffithobservatory.lacity.gov/exhibits/exterior-exhibits/roof-terraces/)
  guide the roof walks, side galleries and curved south promenade. Relative to
  the level entry, the east apron (-0.3 m), cafe (-3.6 m), south walk
  (-0.25 m) and wing roofs (+8.5 m) are estimated. The entry clears the
  highest adjusted perimeter sample by 0.35 m. Each retaining wall extends
  0.6 m below its own lowest sample. The shared DEM stays unchanged.
- Only tile 12:6 intersects the site. The runtime adapter excludes the way
  (including any numbered components) after source decode or restoration.
  Zero height excludes all three render variants and district window lights.
  Contact candidates omit the source entirely. Prepared model keys change
  only for that tile and its parent district. Ways 422131197 and 481608931
  remain independent. Source totals continue to count replaced footprints.
- The same site drives oriented contact volumes, circular drum footprints
  and three tapered-in-steps dome envelopes. Open decks retain clearance.
  Small architectural trim and parapets are visual approximations. Only
  detail materials switch at 420 m. Landmark illumination follows city night.
  The render-only browser fixture at `tests/fixtures/browser/lax-griffith.html`
  exposes `griffith.shot(east, height, south, night)` and `griffith.frame(t)`
  for a continuous north-to-south pass over -1 through 1 at 42 km visibility.
  Both use real airport and city loaders, with no active flight state.

## Hollywood Sign, Mount Lee

The current nine panels are separate from the footprint-based buildings.
[Hollywood Sign Trust](https://www.hollywoodsign.org/faq) locates them in
Griffith Park and describes the unlit night appearance. The
[City assessment, PDF p. 39](https://planning.lacity.org/odocument/f8757487-8144-4d69-9f68-0d896183649f/ENV-2019-500-F.pdf#page=39)
describes 45 ft letters, 27 inch sheet strips and steel on concrete.
Its summary length of 450 ft (137 m) exceeds the visible H–D span in the
orthophotos. The model preserves the measured layout, about 106 m (349 ft)
across, consistent with the [2012 repaint report](https://goldenglobes.com/articles/hollywood-sign-gets-facelift/).

- The latitude and longitude table uses estimates from USDA FSA
  [NAIP](https://planetarycomputer.microsoft.com/dataset/naip) 60 cm RGB,
  tile 3411854 SW, 6 May 2024, checked against 11 May 2022 and 5 May 2020.
  For reproduction, use the 360 × 200 window at column 8362, row 10204
  in `ca_m_3411854_sw_11_060_20240506` (NAD83 / UTM 11N).
  The upper left corner is E 378019.2, N 3777879.6 m. Read each bright
  strip along the dark shadow edge, interpolate breaks in the two Ls
  and Y, and convert the centres to longitude/latitude. Headings are
  outward normals clockwise from true north. The near-vertical sheets
  have image displacement between years. Allow several metres of position
  uncertainty. [OSM relation 1706337](https://www.openstreetmap.org/relation/1706337)
  (© OpenStreetMap contributors, ODbL) provided an independent order
  and span check. The reference photos are not redistributed.
- The small local ground tile uses USDA FSA NAIP 11 May 2022, item
  `ca_m_3411854_sw_11_060_20220511` from the existing LAX catalog.
  Bilinearly sample its RGB at the 1536² pixel centres of the north-up
  geographic bounds in `mountLee`, then encode WebP Q89. This fills the
  gap outside the airport and downtown detail coverage via the same
  cache, distance selection and GPU texture slots. The DEM is unchanged.
- The [letter measurements, p. 2](https://www.cryan.com/pdf/Hollywoodsign.pdf#page=2)
  inform the widths and strokes. The last two Os use the first O's width
  to fit their visible outlines and separation. The
  [front and side view](https://commons.wikimedia.org/wiki/File:Hollywood_sign_(8485145044).jpg)
  informs the polygonal counters and relative bottom heights. The
  [rear view](https://commons.wikimedia.org/wiki/File:Hollywood_Sign_from_behind.jpg)
  shows horizontal rails, upright pairs, extra centre posts and ladders.
  Clearances, 8 cm panel depth, truss sections, rakes and concrete pads
  are visual estimates adapted to the game's 250 m DEM.

| Panel | NAIP centre in window (px) | Normal (°) | Width (m) | Eastward gap before (m) |
| --- | --- | ---: | ---: | ---: |
| H | 120.5, 122.5 | 179.2 | 10.21 | — |
| O | 142.75, 128.5 | 181.3 | 10.06 | 3.28 |
| L | 163.25, 125.25 | 172.3 | 9.45 | 2.58 |
| L | 180.25, 123 | 170.4 | 9.45 | 0.86 |
| Y | 197.75, 120 | 169.3 | 10.67 | 0.59 |
| W | 218.25, 112.25 | 171.3 | 12.12 | 1.03 |
| O | 238.5, 110.25 | 175.3 | 10.06 | 1.15 |
| O | 259.25, 107 | 174.4 | 10.06 | 2.42 |
| D | 280.5, 114.5 | 181.3 | 10.06 | 2.79 |

`cityLayout().sign` supplies one oriented contact box per letter and
its rear frame, including the open areas, independent of render distance.
The panels and main frames each use one continuous batch. A 64 × 1 pixel
procedural texture adds ribs and seams to the panels. Alongside the office
facade, this brings the city total to two procedural maps. The additional
detail tile brings the LAX catalog to 20 without increasing the four-entry
imagery cache. A third batch
adds ladder rungs and lower ties inside 360 m and leaves beyond 400 m
(THREE.LOD at unit zoom). Each pad extends 25 cm below its own ground
sample. The sign is constructed at city load outside the dense tile cache.
Use `game/tests/lax-hollywood-sign.test.mjs` for geometry and contact and
`ops/check-lax-hollywood.mjs` for the game camera pass. The camera moves
independently of the aircraft in the LAX takeoff world.

## Santa Monica Pier

The game models the permanent layout in the local NAIP 2022 imagery. The
temporary construction detour during bridge replacement is omitted.
[Santa Monica Conservancy](https://smconservancy.org/property/santa-monica-pier/)
distinguishes the narrow northern Municipal Pier from the broad Pleasure Pier.
[Public Works drawing 6380](https://static1.squarespace.com/static/5e0e65adcd39ed279a0402fd/t/60f7034f0e14753fd5d23337/1626800975869/b5-BLANK_ENTIRE_DECK_2021.pdf)
informed the approximate plan, parking, building row, wheel orientation,
fishing bays and expanded pier head. The games and restaurant fronts are
simplified. No imagery or drawing is distributed with the model.

The two registration points in `data/lax-santa-monica-pier.json` are centres
of the city pack's © OpenStreetMap contributors ways 336889636 and 336557575
(ODbL). In the LAX projection the arcade lies 172 m southwest of the Looff
Hippodrome. Local coordinates are metres seaward (u) and northwest (v).
Panel records give name and u/v intervals. Building records give name, centre,
length, width, estimated height and colours. The shore approach meets Ocean
Avenue at the terrain grade plus the local road lift of 2.97 m. Its 138 m
clear approach and 12 m width approximate the existing
[bridge including landings](https://documents.coastal.ca.gov/reports/2024/11/W7a/W7a-11-2024-report.pdf)
(488 by 39 ft). The flat deck starts past the raised beach terrain. The deck
runs 489 m from the front walk to the seaward rail. The broad platform spans
91 m and the exposed municipal walkway spans 11 m. Rectangular panel envelopes
cover about 33,700 m² excluding the approach, compared with drawing 6380's
349,574 ft² (32,477 m²). Small recesses, stairs and split levels are simplified.

The 8.2 m offshore deck elevation above MSL, 0.51 m pile diameters, spacing,
beam depths and building heights are visual estimates. The
[Coastal Commission report](https://documents.coastal.ca.gov/reports/2012/3/Th6b-3-2012.pdf)
describes about 2,000 piles. Here 1,887 supports extend 1.6 m below the shared
land or sea contact surface. This provides immersion without a seabed survey.
The sea mesh is drawn 0.15 m above that datum. No DEM, sea mask or water
depth rule changes. Contact uses conservative oriented spans including the
understructure, building boxes, a wheel envelope and successive track spans.

[Pacific Wheel](https://pacpark.com/santa-monica-amusement-park/ferris-wheel/)
has an 85 ft diameter (25.908 m). A modelled 16.6 m axle above deck puts the
upper rim at 37.754 m MSL. The axle height, gondolas and static LED pattern are
estimates. The [West Coaster](https://pacpark.com/santa-monica-amusement-park/roller-coaster/)
reaches 55 ft above deck. Its centreline interpolates a lift, descending
helix, two hills, wheel-side helix and return to the station.

The pier replaces specific source footprints in LAX building tiles 5:-7 and
6:-7 and five redundant service ways on road tile 2:-3. Only their prepared
models and affected district models use new cache keys. The source stays
unchanged. The always-visible body and night lights each have a single mesh.
Braces and other small details enter at 640 m and exit at 690 m. To inspect
the actual game world, run `node ops/check-lax-pier.mjs <base-url> smoke`
with CDP, then `stills` and `fly` with the same output directory and printed
target ID as the last two arguments. Use a fresh directory per version.
The independent camera moves through the rendered world without advancing
a mission or setting aircraft pose.

## API and collision contract

```js
const options = {project, heightAt, landmarks};
const envelopes = landmarkEnvelopes(options); // No THREE / DOM dependency.
const {group, colliders, stats} = buildLaxCityLandmarks({
  THREE, group: cityGroup, ...options,
});
```

`landmarks` contains optional `sofi`, `forum` records and a `downtown` array.
Records carry `id`, `name`, `geometry: [[longitude, latitude], ...]`,
`longitude`, `latitude`, and normalized `heightM`. `widthM`/`depthM` are optional
fallback dimensions for source point records. Missing architectural heights or
dimensions receive bounded visual estimates; the source pack distinguishes
those from tagged heights.

The pure `landmarkLayout` and `landmarkEnvelopes` exports use exactly the same
orientation, shared ground samples and architectural heights as the meshes.
Each envelope is a conservative axis-aligned bounding box:

```js
{id, name, cx, cz, width, depth, baseY, height, topY, yaw: 0}
```

`baseY` includes the lowest sampled foundation ground; `topY` is centre grade
plus the record's architectural height. Therefore `height` is the envelope's
total height and can be slightly greater than `heightM` on sloping ground.
For a curved canopy or a stepped crown, the box includes some empty space:
this is deliberately a reduced-order building envelope, not triangle contact.
It does not include arbitrary adjacent streets, plazas or residential blocks.
SoFi's roof-seam vertices are capped at the roof top so they never extend above
the shared collision envelope. Rendering never writes flight state or DEM.

## Rendering and native verification

The original skyline and stadium set has two stadiums and fourteen downtown towers, using
16,031 triangles and eleven shared materials including canopy seam lines,
before the world's material batching. Tower windows repeat at an estimated
3.6m floor spacing with original procedural glazing; selected floor belts,
street podiums, crowns and the Aon charcoal facade add variation. Roof shapes
and floor articulation remain original visual estimates within the existing
envelopes. There are no per-seat objects, large transparent interior layers
or external texture/font requests.

Native checks construct meshes with the actual airport projection/shared
terrain, verify finite uploaded attributes, verify source/top-height alignment,
and confirm every transformed landmark vertex lies within its corresponding
pure collision envelope. The city owner performs final in-game screenshots,
frustum/draw-call checks and physical-flight validation after integration.

For a checkpointed sweep, use `PIER_START` and `PIER_END` (exclusive) to
restrict `fly` to a frame interval. Omit the target ID to resume after closing
the browser. The default is 180 frames at 832 × 468. Keep the same frame
count, canvas size and source version throughout. Each numbered PNG comes
from one rendered camera pose. The matching `frames.jsonl` record includes
the camera, draw statistics, detail state, cache status and rendering time.
