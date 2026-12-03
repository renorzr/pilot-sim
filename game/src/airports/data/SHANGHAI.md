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
