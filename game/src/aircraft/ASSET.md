# Skyline 320 exterior and interchangeable paint

The original code-authored A320-proportioned airframe has one stable UV layout,
external paint atlases and selectable wingtip geometry. It is an authored game
model, not manufacturer CAD or an engineering/training model.

The [aircraft foundation](../../../docs/AIRCRAFT-FOUNDATION.md) describes shared
runtime adapters, model construction helpers and version compatibility. The
current definition is `definitions/a320.json`; `rig.js` executes its declarative
animation bindings. `ops/aircraft/a320.py` owns the model-specific template.
The independent [A380 exterior and systems](../../../docs/A380.md) use their own
definition, template and UV/paint contract through the same runtime.

## Runtime contract

- `public/assets/aircraft/skyline-320-uv1-v2.glb`: texture-free geometry with named
  animation joints, UVs, sharklets and small wingtip fences. Only the selected
  wingtip meshes enter the static airframe batch. UVs and animation joints are
  preserved during batching.
- `game/src/aircraft/catalog.js`: model/layout/version validation, immutable
  appearance identity, local resource URLs and texture size selection.
- `game/src/aircraft/livery-manifest.json`: generated dimensions, SHA-256 and
  byte sizes, matching `public/assets/aircraft/liveries/manifest.json`.
- `public/assets/aircraft/liveries/<id>/v<revision>/paint-{2048,4096}.ktx2`: one complete
  opaque colour atlas per size. Only the selected size/livery is loaded.
- `public/assets/aircraft/basis/three-0.187.0/`: pinned, self-hosted decoder.
- The older `skyline-320.glb` is retained for existing sessions and baseline
  comparisons. New flights use the UV1 asset.

`loadAircraftVisual({THREE, renderer, loadingManager, appearance})` loads the
model and atlas before exposing the visual. It detects GPU compression support,
sets sRGB colour sampling and anisotropic filtering, and owns the loaded
resources. Every atlas is disposed once, including failed/stale loads. Source
SVG/PNG files are authoring resources and are not requested during play.

The ordinary appearance is `a320 / sharklet / yunji`. The 1549 profile declares
`a320 / wingtip-fence / us-airways-n106us-2009`. The flight state and each replay
segment retain independent copies of model, geometry variant, livery, model
version, livery version and UV layout. Intro, retries, final practice and rescue
copy that same appearance. A world also honours the recorded state when replaying,
replacing a previous aircraft only after the new resources finish loading. Late
loads for a disposed/replaced world are released.

The returned visual has `group`, `update`, `stats`, `anchors`, `appearance`,
`detailParts` and `dispose`. Its update changes visual actuators only, never
physics position, velocity, capability, failures or mission assessment.

## Stable UV template and artwork

`ops/assets/aircraft/uv1.json` is the packing contract. Atlas rectangles use a
2048-square authoring space, with gutters between islands. A 4096 output scales
that exact layout; it does not unwrap or repack the model. The labelled
`public/assets/aircraft/liveries/a320-uv1-template.svg` is for painting new liveries.

- Fuselage left and right occupy separate half-circumference strips. The seam
  follows the crown/belly; titles and registration read correctly on both sides.
- Fin and rudder use the same aircraft-space projection, so a line continues
  over the hinge while each surface retains its animation.
- Engines and wingtips have separate left/right islands. Wing upper and lower
  surfaces have independent islands; flaps/slats/ailerons keep their source-space
  coordinates when deployed. Gear doors follow the fuselage paint.
- Glass, lamps, tyres, bare metal and mechanical parts retain separate materials.
- Airline titles, registration, cheatlines and tail motifs are painted into the
  atlas, rather than built from lettering/logo meshes. No runtime font is needed.

### Cloudline A320 sample

New Yunji flights use paint v2 with the same model v1 and sharklets.
Recorded v1 identities still use the original atlas. US1549 pins N106US v1
and fences. Generate only the new paint with
`python3 ops/build-aircraft-liveries.py --yunji-v2 --toktx /path/to/toktx`.
The versioned manifest describes the runtime KTX2 files. Both PNG sizes
are rendered from the same SVG in `liveries/yunji/v2/`.

The fixed outlines in `public/assets/brand/cloudline_air_horizontal.svg`
and `public/assets/brand/cloudline_air_icon.svg` come from
`379e2177bbdcf88f3304348ba4438edf1f258fe9`. The title compensates for
angular projection above the 1.74 m window tops and 1.97 m overwing exits.
Place it aft of the forward door, with YJ-320 ahead of the rear door.
Project both labels forwards in each island. Reverse only the curved bands.
The fin uses a white lower wave on navy. Engine bands reflect about the
top centreline with solid navy at the wrap. Recalculate these projections
from the target UV contract before using the artwork on another aircraft.

### Cloudline fleet

The A319, A330-342 and A380 use the same outlined brand artwork without a
slogan. `ops/cloudline.py` converts the title bay and aft marking from metres
to each UV1 island. A319 keeps the title forward of the overwing exits.
A330-342 uses the first door bay. On both A330-342 model versions the runtime
samples the symmetric v2 nacelle bands from one half of the island to avoid
interpolation across the underside seam. A380 titles sit above the upper
windows and all four engines use the bands. QF32 retains VH-OQA v1.

Use `--yunji-v2` with `ops/build-a319-livery.py`, `ops/build-a330-342-liveries.py`
or `ops/build-a380-livery.py` to generate only that model's current Cloudline
paint. Pass `--output-dir` to stage a review without updating runtime catalogs.
Run `python3 ops/build-cloudline-narrowbody.py` from the repository root with
`basisu` 1.16.3 on PATH and its authoring dependencies on NODE_PATH
(`@resvg/resvg-js` 2.6.2 and `dejavu-fonts-ttf` 2.37.3). It uses the A321
UV1 panels for Cloudline v1 and the two side projections for the glazed
737-300 v2. Only the v2 Classic can use this paint. Historical missions
retain Ural and TACA. Menu preferences store a paint ID, while recordings
pin the paint revision. Use `node ops/check-fleet-preview.mjs <url>` with
a clean CDP browser profile to exercise selection, verify the loaded aircraft
and return from each unstarted briefing. Append `briefing` and optional model
IDs to check just that portion.

Open `aircraft-review.html?model=a319` (also `a320`, `a330-342` or `a380`) for synced v1/v2 views and original
PNG links. The A330 cockpit group compares model versions with fixed paint.
For a short flight with both exterior sides, run
`node ops/check-aircraft-livery-ui.mjs <url> --ordinary=a380` with the desired model.
For A320 menu checks on a stable QA build, use
`node ops/check-aircraft-livery-ui.mjs <url> --covers`.

`ops/build-aircraft-liveries.py` authors the original YUNJI AIR appearance and a
period-inspired N106US paint reproduction. Historical colours and insignia are
redrawn approximations from the aircraft photograph on the
[FAA Flight 1549 page](https://www.faa.gov/lessonslearned/transportairplane/accidents/N160US).
No reference photograph or third-party aircraft texture is bundled. The small
wingtip fences replace the modern sharklets for that scenario. Engine geometry,
glazing and other detailed construction remain authored visual estimates.

To add an event on the same model, paint against UV1, add immutable/versioned
atlas resources and their manifest entries, and declare the appearance in the
event profile. Geometry differences require a structural variant; another
aircraft type requires its own geometry, UV contract and performance preset.
Never overwrite released atlas versions or repack UV1: introduce a new version
and retain the previous catalog entry/resources for recordings and open sessions.

## Rebuilding and verification

A normal checkout builds/tests using the checked-in assets, without Blender,
CairoSVG, downloads or historical QA files. Authoring requires Blender 4.0.2,
Python CairoSVG/Pillow (DejaVu Sans installed), and KTX-Software `toktx` 4.4.2:

```sh
python3 ops/build-aircraft-liveries.py --toktx /path/to/toktx
blender -b --python ops/build-aircraft.py -- --model a320 --output-dir /tmp/aircraft-review
node ops/build-aircraft-check.mjs /tmp/aircraft-review/skyline-320-uv1-v2.glb
node --test game/tests/aircraft-visual.test.mjs game/tests/aircraft-livery.test.mjs
```

The Blender source generates geometry first, exports the texture-free GLB, then
binds the external PNG for its preview. `--preview-livery us-airways-n106us-2009`
selects historical paint/fences for the preview; `--skip-preview` omits rendering.
Review staged geometry before replacing the served version. The generated
metadata and validation JSON accompany that model. Binaries and fonts used only
for authoring are not distributed; the decoder's Apache-2.0 notice is retained.

## Coordinate frame, contacts and actuators

Metres, X right, Y up, nose -Z. Length is 37.57 m, sharklet span 35.80 m,
small-fence span about 34.10 m, tail height 11.76 m above level ground. The common
root has longitudinal bounds -16.5…21.07 m and gear-down Y bounds -2.8…8.96 m.
These are game geometry estimates, not a claim about a certified mass centre.

`contact-anchors.js` shares main/nose tyre and water-contact anchors. Wingtip
presentation anchors match the selected structural variant. Changing paint does
not modify contact, flight dynamics, damage or scoring. The pressure-shell belly
is Y=-0.93 m; the wrapping fairing reaches -1.17 m, 0.24 m below it. The existing
12-degree ground-rotation clearance and cockpit-eye checks still apply. Captain
eye is X=-0.55, Y=2.30, Z=-13.40 m, following the same physical attitude and visual
root correction as the exterior, including during flotation.

Named joints retain independent gear, doors, steering, wheels, flap pairs,
slats, spoilers, ailerons, elevators, rudder, fans, reversers and lights. Gear and
flaps use actual actuator positions. AP surfaces use actual control commands.
Fans use independent actual N1; failed engines cannot gain working thrust or
reverse from their visuals. Simulation time controls flashes and pause freezes
fan/wheel animation. Original engine sound and the cockpit artwork are unchanged.

## Rendering budget

The ordinary model has 59,560 triangles; the fence variant has 59,486, compared
with the original 60,192. Both have 10 materials. A matched browser geometry
fixture with all lamps visible measures 60 submissions, versus 61 for the old
asset. Shadow and scenery calls remain separate from that comparison.

Default paint is 2K. 4K is selected only for high resolution desktop-sized views
when the renderer supports it. In the checked Chromium/SwiftShader BC7 path the
2K mip chain occupies 5,592,432 bytes (5.33 MiB); 4K occupies 22,369,648 bytes
(21.33 MiB). GPU formats/fallbacks and device frame rates vary. PNG download size
is not a GPU-memory estimate. The 2K KTX2 downloads are approximately 31 KB for
YUNJI and 40 KB for N106US, plus the decoder on its first use. Repeated swaps and
release return the fixture's texture/geometry counts to baseline.

## A320 family exterior glazing

A319 v3, A320 v2 and A321-211 v2 retain each aircraft's UV1 layout, paint
revisions, contacts and cockpit eye. Earlier GLBs remain available for recorded
flights. Sichuan 8633 pins A319 v3 with B-6419 paint v1, US1549 pins A320 v2
with N106US paint v1, and Ural 178 uses A321-211 v2 with VQ-BOZ paint v1.

The following photos were used for visual proportions only. Camera distance
and elevation vary. The dimensions are game estimates, not surveyed station
data. No source images are included in the assets.

- A319 [front](https://commons.wikimedia.org/wiki/File%3AG-EZBR_easyJet_Airbus_A319-111_-_cn_3088_taxiing_14july2013.JPG), [quarter](https://depositphotos.com/editorial/the-front-nose-and-cockpit-of-apassenger-plane-the-cockpit-glazing-blue-sky-in-the-338101072.html), [side](https://community.infiniteflight.com/t/my-first-plane-spotting-paris-orly-ory-lfpo/575475)
- A320 [front](https://newsaero.info/airlines/tunisair-renforce-sa-flotte-avec-deux-a320-en-location-acmi?true=8469), [quarter](https://www.vozpopuli.com/economia/transporte/el-shock-del-petroleo-borra-20000-millones-en-bolsa-a-las-grandes-aerolineas-en-dos-meses.html), [side](https://www.unionesarda.it/news/mondo/airbus-ferma-migliaia-di-aerei-collegamenti-a-rischio-possibili-danni-da-radiazioni-solari-l1s9znqk)
- A321-211 [front](https://www.flightaware.com/photos/view/photo/1001473-fd621b85c2aed44a63c7bdec129c109f687924a7/staffpicksmonth/size/vga), [quarter](https://photoenrichments.com/products/delta-air-lines-airbus-a321-nose-close-up-color-photograph-appm10052), [side](https://www.aeroinside.com/13571/ural-a321-at-moscow-on-aug-15th-2019-bird-strike-into-both-engines-forces-landing-in-corn-field) ([N390DN variant](https://www.flightradar24.com/data/aircraft/n390dn))

Each definition's `authoring.cockpitPanes` gives the front pane in (X,Y),
the sliding pane's aft edge and the aft pane in (distance aft of nose,Y), in
metres. The sliding pane starts 115 mm aft of the front pane's outboard edge.
The loft is sampled in those projections and mirrored. The crown of the
radome seam passes below the glazing. On A319 the shell is clipped 35 mm
inside the front contour in projection before the same shortening transform
is applied to the cut edges. Only the starboard forward patch is bound to
`Sichuan_right_windshield`.

Run the family Blender command above with `--model a319`, `--model a320` or
`--model a321-211` and `--skip-preview`. Pass the resulting versioned GLB path
to `node ops/build-aircraft-check.mjs` to regenerate its validation report.

Generate Yunji paint using `python ops/build-a319-livery.py --yunji-v2 --toktx /path/to/toktx`
(CairoSVG, Pillow and KTX-Software 4.4.2). Both paint authors merge their own
manifest entry so rebuilding historical paint preserves Yunji. Runtime uses the
2048/4096 KTX2 atlases with complete mip chains; PNG/SVG files are authoring inputs.

A330-203 v1: independent 58.82m single-deck widebody, 60.3m span, two animated fans/reversers, articulated flaps/slats/ailerons/elevators/rudder and ten-wheel gear. Original geometry uses shared primitive helpers, not a stretched narrowbody. `ops/build-aircraft.py --model a330-203` dispatches the authoring template; `ops/build-af447-livery.py` builds its independent UV atlas.

## A330-342

`SkylineA330342` is an independent A330-300 / Trent 700 authoring template,
63.66 × 60.30 × 16.79 m, 10 wheels, own station/door/gear/engine layouts and
`a330-342-uv1`. It uses `yunji-a330-342` v2 by default. CX780 pins
`cathay-bhll-2010` v1. Rebuild with `ops/build-aircraft.py -- --model a330-342`
under Blender and `ops/build-a330-342-liveries.py --yunji-v2 --toktx /path/to/toktx`.
The geometry checker recognizes its root. [Source, calibration and contact
contract](../../../docs/A330-342.md) documents which details are estimates.
The separate A330-203 and Air France paths/bytes remain unchanged.

### A330 cockpit v3

The -203 and -342 register independent `*-uv1-v3.glb` resources with unchanged
UV/livery contracts and preserved v1 and v2 paths. Shared explicit 3D glazing and stitched
nose-crown authoring lives in `ops/a330_cockpit_geometry.py`; reference attribution,
version rules, measured reports and real-loader comparison instructions are in
[docs/A330-COCKPIT.md](../../../docs/A330-COCKPIT.md).
