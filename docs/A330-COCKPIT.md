# A330 cockpit glazing

A330-203 and A330-342 now default to geometry asset version 3. The two forward
windshields meet at a narrow central post; each side has a sliding pane and a
five-corner fixed rear pane with the cut upper aft corner characteristic of this
Airbus nose. The six panes are planar, share their edges with 45 mm painted
frames and 12 mm gaskets, and are mirrored about X=0. These sizes and plane
angles are visual estimates, not manufacturing measurements.

## Evidence and interpretation

The source register is [a330-cockpit-reference.json](../ops/assets/aircraft/a330-cockpit-reference.json).
It records author, date, angle, licensing and which features were checked:

- [PH-AOF A330-203 close-up](https://commons.wikimedia.org/wiki/File:KLM_Airbus_A330-200_PH-AOF_cockpit_close_up_(5509326313).jpg), Pieter van Marion, 4 March 2011, CC BY-SA 2.0: elevated nearly frontal view, centre post, lower/upper windshield outline, lateral panes and bilateral symmetry.
- [B-HLL A330-342](https://commons.wikimedia.org/wiki/File:Airbus_A330-342,_Cathay_Pacific_Airways_AN1242864.jpg), Konstantin von Wedelstaedt, 5 April 2007, GFDL 1.2 only: forward three-quarter view, side-window proportions and their position relative to the nose and first door.
- [Airbus A330 Aircraft Characteristics, December 2025](https://www.aircraft.airbus.com/sites/default/files/2025-12/AC_A330_20251201.pdf), copyright Airbus: front and side drawings in 2-10-0, PDF pages 165–178; cockpit visibility in 4-4-0, pages 327–329. The visibility chart distinguishes windshield, sliding and fixed windows and confirms a common A330-200/300 arrangement. Its field-of-view angles are **not** window-plane angles.
- [Aircraft Recognition Guide nose detail](https://www.aircraftrecognitionguide.com/airbus-a330), updated 20 August 2026: side detail confirming the upper aft corner cut.

Photographs have different perspective, camera height and lens compression.
They establish topology and appearance, not exact coordinates. No photograph
or Airbus artwork is redistributed with the game. Source links remain on the
review page. A330 common nose topology is shared, while the two templates retain
independent pressure-shell stations and independent physical definitions.

## Authoring and compatibility

`ops/a330_cockpit_geometry.py` owns explicit local 3D frame outlines, constant
width planar insets, outward glazing normals and mirror winding. The station
datum is each definition's existing cockpit-eye Z. No physical coordinate,
cockpit eye, contact point, engine, door, gear or animation binding changes.

The local cut extends from the first ring behind the nose tip to the round
roof aft of the last cockpit pane. A symmetric cubic radial basis spline
fits the surface between the original shell, radome and roof guides and
the six frame contours. Surface points and tangent normals use the same
guides, with more smoothing for the tangent fit. Normals follow the vertex
indices through welding to avoid coordinate rounding errors.
Frame outer edges are split along their original straight
lines and shared with the constrained triangulation. The pressure shell keeps
its inward winding and double-sided material. The seam is welded before UV
projection, including the centreline split between the two atlas islands.

The original UV projection and all existing livery textures are retained.
The exporter uses Blender 4.0.2 with its bundled NumPy.
`--asset-version 3` selects the registered export path, root revision and
metadata name. Version 1 and 2 resources are archival and are never overwritten.

```sh
blender -b -t 2 --python ops/build-aircraft.py -- --model a330-203 --asset-version 3 --skip-preview
blender -b -t 2 --python ops/build-aircraft.py -- --model a330-342 --asset-version 3 --skip-preview
A330_WRITE_REPORT=1 npm --prefix game run test:a330-cockpit
node ops/build-aircraft-check.mjs public/assets/aircraft/skyline-a330-uv1-v3.glb
node ops/build-aircraft-check.mjs public/assets/aircraft/skyline-a330-342-uv1-v3.glb
```

New flights use v3. An explicit v1 or v2 appearance in checkpoints and recordings still
resolves to its old GLB. AF447 uses the -203 and Air France paint in both modes,
including retry and replay. `af447-definition-v1.json` preserves the original
-203 definition byte for byte. `af447-preserved.json` retains its original hash
and every old model/texture hash. The visual allowlist test checks the
definition against the pre-v3 digest at `390e42b1` after undoing just the new
registration and default selection. This includes the intervening CONF 1+F
and warning profile changes. New CX780 flights pin the -342 v3 with the
original Cathay livery.

## Verification and review

`game/tests/a330-cockpit-geometry.test.mjs` validates both native GLBs, dimensions,
finite nonzero triangles, planar outward normals, mirrored vertices, five-corner
rear panes, plane rakes, areas, post spacing, closed edge incidence, dense glass
interior/edge ray samples and occlusion after the actual runtime material merge.
It also compares unrelated mesh positions, UVs and normals byte for byte and
checks pressure-shell triangle/UV projections outside the local cut. Inside
the cut it checks the centreline profile, adjacent normals, UV seam normals
and the cylindrical projection onto both fuselage islands. The
`*-v3-validation.json` reports beside the GLBs contain measured results. Export
metadata contains the actual outline coordinates. These are generated checks,
not claims of exact aircraft engineering dimensions.

`aircraft-review.html` compares v2 and v3 geometry with `loadAircraftVisual`, using
actual compressed 2K/4K textures. It supports the -203 Air France and -342 Yunji
and Cathay combinations, synced orbit/zoom, front, both sides, both front obliques,
close-up and whole-aircraft views, perspective/orthographic cameras, light
movement, articulation and PNG downloads from the two matching cameras.

```sh
PILOT_CDP_URL=http://127.0.0.1:19339 node ops/check-a330-cockpit-ui.mjs <stable-site-url> review
PILOT_CDP_URL=http://127.0.0.1:19339 node ops/check-a330-cockpit-ui.mjs <stable-site-url> history
PILOT_CDP_URL=http://127.0.0.1:19339 node ops/check-a330-cockpit-ui.mjs <stable-site-url> airline
npm --prefix game run test:a330-342
npm --prefix game run test:af447
npm --prefix game run build
npm --prefix game run test:sites
```

Browser outputs, request status/timings, decoded texture identities and screenshots
are written under ignored `qa/a330-cockpit/`. History checks use both AF447 starts,
normal controls to generate actual failed-flight replays, camera changes and
retry. Airline checks start an ordinary Cathay route and takeoff practice, then
a Yunji landing practice with a real failed-flight replay and retry. Deliberate
failure is for display validation, not successful-flight evidence; successful
force-integrated flight regression is covered by `test:a330-342`. No flight pose,
result or clock is assigned in browser checks.

The existing `.workbench/deploy.json` publishes this review with the game at
`https://flight.awsdev.renorzr.top/aircraft-review.html`. Backend owns deployment;
the developer does not overwrite the hosted site or create a second public
service. Backend verification checks the actual HTTPS HTML and all built asset
hashes, including all three GLB versions and all texture resolutions. Local QA servers
are internal, temporary and stopped after checks; the hosted page remains part
of the game for acceptance.
