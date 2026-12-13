# Chengdu Shuangliu (ZUUU / CTU)

Normal airport practice, CTU airline routes and Sichuan 8633 share this airport
and its source frame. The operational runway is **02R**, 3599 m long; terrain
heights are relative to its 512.369 m MSL threshold. Routine flights use A320;
the historical flight retains its fixed Sichuan A319 and emergency systems.

Airport massing follows pinned OpenStreetMap terminal/hangar/tower outlines.
Original procedural facade bands, mullions, roof ribs/skylights and hangar doors
use shared instance batches. Untagged heights are visual estimates, including
T2 25 m and the tower 68 m; these are not measured architectural models. Solid
buildings use the same footprints/heights for rendering, contact and replay.

The ground route uses source stand **612**, connected parking lead-in and taxiway
vertices, a holding position 110 m outside the 02R axis, then a documented game
alignment arc. Pushback and optional taxi skips remain explicit transitions;
ordinary taxi/flight stay force integrated. Arrival exits follow the source
network back to the same stand. These are game clearances, not operational data.

The initial BOKR9W segment follows the archived CAAC coding table effective
2026-04-15 1600Z: fly over UU463, heading 039° magnetic to **750 m MSL**, right
to UU412, left toward UU413. The handoff partway toward UU413 is a game endpoint,
not another published fix. It is not a complete/current SID or navigation aid.

- [CAAC original coding table, archived mirror](https://chart.wuhanqing.cn/Terminal/ZUUU-成都双流/ZUUU-0C-1-DATABASE%20CODING%20TABLE.pdf)
- [CAAC original waypoint list, archived mirror](https://chart.wuhanqing.cn/Terminal/ZUUU-成都双流/ZUUU-0W-1-WAYPOINT%20LIST.pdf)

The 60 km city pack includes 742,135 buildings (52 MiB compressed) and combines OSM and the CC-BY-4.0 East Asian building dataset
(Shi et al., 2023, [doi:10.5281/zenodo.8174931](https://zenodo.org/records/8174931)).
OSM tagged heights/floors take precedence. Missing heights use stable
neighbourhood/type/area estimates, with a near-airport low-rise limit applying
only to estimates. Roof colours sample the native satellite pixels; facade
colours are plausible estimates. All eligible footprints use the existing shared
near/middle/far building templates, spatial LOD and IndexedDB prepared cache.

The self-hosted RGB imagery uses complementary **same-day 2026-05-05** Sentinel-2
swaths, native **10 m**. It is not high-resolution aerial photography. Metadata
retains each acquisition, cloud percentage, source URI/hash and Copernicus
notice. A 61 km overlay uses the exact 500 m terrain grid/triangles; the larger
320 × 260 km DEM retains its altitude/slope snow shading outside the city.

Road topology, lane/speed/class estimates, driving side and woodland outlines
come from the pinned Sichuan Geofabrik OSM PBF, snapshot 2026-11-30, SHA256
`cb733a88c9249121c882a149dbdc581e31f4a9a7e510e89a220c8f90eba038b1`.
Moving vehicles follow the aircraft/camera across regional road tiles. Tree
placement is estimated inside mapped woods, with road/runway/building exclusions.
These systems use the same contact geometry, persistent caches and budgets as
other airports. Attribution: © OpenStreetMap contributors, ODbL-1.0.

Optional authoring commands (normal checkout/test/build uses bundled outputs):

```sh
node ops/qa/run.mjs run -- sh -ec '
  python3 ops/fetch-shuangliu-city.py
  python3 ops/build-shuangliu-airport.py
  PILOT_TAXI_AIRPORT=shuangliu node ops/build-arrival-taxi.mjs
  python3 ops/build-shuangliu-imagery.py
  python3 ops/build-shuangliu-city.py
  node ops/pack-city-buildings.mjs "$PILOT_QA_RUN_DIR/shuangliu-city/buildings.jsonl" shuangliu 1
  python3 ops/build-airport-traffic.py --airport shuangliu
  python3 ops/build-airport-traffic.py --airport shuangliu --regional
'
node ops/qa/run.mjs run -- sh -ec '
  python3 ops/prepare-shuangliu-radio.py
  node ops/compose-radio-phrase-recipes.mjs "$PILOT_QA_RUN_DIR/shuangliu/radio/recipes.json"
  node ops/finalize-shuangliu-radio.mjs
'
```

Authoring Python needs NumPy, Rasterio, PyProj, PyShp, Shapely, PyOsmium and Pillow;
radio authoring additionally needs Edge TTS, FFmpeg and ignored local Fish
credentials. Only missing short CTU/runway/stand phrases are recorded in the
approved voices; common radio stays shared. No credentials or synthesis runs in
the browser or a normal build. Authoring sources/caches under `/tmp` and `qa/`
are optional and are not shipped.

## Sichuan mountain corridor (visual revision 2)

The historical flight and ordinary CTU world share a fixed 104 × 80 km
mountain detail patch west of the city. Its 250 m triangles are resampled
from the original attributed Mapzen Terrarium z10 pixels (approximately
132 m at this latitude), rather than upscaling the old sparse airport grid.
A 2 km border blends into the existing 500 m triangles, whose faces inside
the patch are omitted. Rendering, contact and GPWS query this same patch.
The airport and 61 km city retain their previous elevation reference.

`shuangliu-mountains-v1.json` includes the source tile hashes.
`public/assets/cities/shuangliu/sichuan-ground-v1.json` records the same-day
2026-05-05 Copernicus Sentinel-2 acquisitions, cloud percentages, source URLs,
license and hash for the continuous 4096 × 2560 regional RGB texture
(about 55 m display pixels, downsampled from native 10 m sources). It covers
102.35–104.7°E / 29.95–31.2°N and fills the mountain-to-city corridor.
Existing city detail imagery continues above that layer. The rock layers,
snow breakup and sub-grid normal relief are authored visual estimates, not
additional measured topography; light still shades them in real time.

Optional rebuilding: `python ops/build-sichuan-scenery.py` (Pillow, NumPy,
Rasterio). Normal checkout/build validates bundled outputs with
`node ops/check-sichuan-scenery.mjs`, without downloading imagery or reading QA caches.
