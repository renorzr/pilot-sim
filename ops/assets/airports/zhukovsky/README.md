# Ramenskoye / Zhukovsky · U6 178, 15 August 2019

The [MAK event record](https://mak-iac.org/en/rassledovaniya/airbus-a-321-211-vq-boz-15-08-2019//)
identifies the flight, departure airport and final position. Page and figure
numbers below refer to the [unofficial English translation of the final report](https://centrostudi-stasa.com/wp-content/uploads/2024/10/MAK.-2022.-FINAL-REPORT-ON-THE-RESULTS-OF-THE-AVIATION-INCIDENT-INVESTIGATION.-Ural-Airlines-178-VQ-BOZ-15-August-2019.pdf)
(SHA-256 `6fa712aec565531840a1d32854d298e0aad22562fb505df3e27594039d70403a`).
No redistribution licence assumed. Only factual observations and original
procedural geometry are used. No chart, imagery, report or map tiles ship.

* pp. 47–49, fig. 29. PZ-90.02 airport coordinates, heights in metres above
  sea level. The 115 m airport reference elevation and chart maximum are
  distinct from the 122.2 m runway 12 datum. Fit independent east/north
  scales to the threshold pair and 131°33′29″ true axis over 4,600 m.
  The local axis is +x right, -z along 12, +y up from 122.2 m. Interpolate
  to 114.5 m at 30 and then to the 105 m plain. No surveyed vertical profile
  is implied. Runway width 70 m, concrete. The 08/26 strip is scenery only.
* pp. 48, 58–61, 135, figs. 29, 40–42, 44, 73. Use the airport plan,
  runway-aligned photo, north-up field overview, ground photos and plotted
  2019 track to place the passenger apron on the right, research hangars
  on the left, parallel taxiway, radio sites, wooded residential edge,
  river bends to the right and agricultural parcels across the leftward
  departure. Dates of the underlying satellite mosaics are unspecified.
  Building footprints, heights, roads, raised crossing, individual trees,
  field margins and river width are visual estimates, potentially hundreds
  of metres off away from the measured anchors. No current map overlay.
* pp. 58–61. Use the investigation text and MAK stop coordinate (09.34″ E
  seconds, differing from 09.24″ on the translation cover). Treat site
  coordinates as co-registered locally with the airport. No separate site
  datum transformation is provided. Rounded distances in the text differ
  from projected along-track and lateral distances by tens of metres.
  Keep the coordinates. The slide is about 345 m. A transverse 6 m ditch
  with 1.5 m depth and a 0.5 m near lip crosses it 160 m after impact.
  Its orientation, extent and water level are estimates. Maize rises 3 m.
  The crop marks the surface type and does not act as a building.

| Control | Longitude E | Latitude N | x m | z m | MSL m |
|---|---:|---:|---:|---:|---:|
| 12 | 38.127763889 | 55.563927778 | 0 | 0 | 122.2 |
| 30 | 38.182286111 | 55.536505556 | 0 | -4600 | 114.5 |
| First nacelle contact | 38.247388889 | 55.511777778 | -667.48 | -9500.93 | 105 |
| Rest | 38.252594444 | 55.510833333 | -806.85 | -9816.56 | 105 |
| Estimated near left | 38.251526 | 55.526900 | -2100 | -8580 | 105 |
| Estimated near right | 38.232612 | 55.514797 | -300 | -8580 | 105 |
| Estimated far left | 38.270135 | 55.517541 | -2100 | -10150 | 105 |
| Estimated far right | 38.251221 | 55.505437 | -300 | -10150 | 105 |

The [hand-authored input and runtime pack](../../../../public/assets/history/ural178/uubw-2019-v1.json)
uses [x, station] in metres. Roads and pavements give two endpoints and
width, belts two endpoints and row count, buildings identifier, centre,
width, depth and height, settlements origin and grid counts. Field bounds
are left, right, near and far. The [manifest](../../../../game/src/history/ural178/manifest.json)
pins the single file by byte length and SHA-256. Its bytes also identify
the geometry semantics for this revision. Preserve this file and its
renderer for saved frames when introducing another edition.

Use `prepareUral178Scene()` from the history module, retain the returned
frame for recording and pass it on retry. Resolve recordings with
`prepareRecording` before sampling. The future playable mission can use
`ural178Scene` as its scene descriptor. No ordinary stand or taxi graph.

## UUBW 2019 v2

Contains modified Copernicus Sentinel data 2019. The
[20 August TCI](https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/37/U/DB/2019/8/S2B_37UDB_20190820_1_L2A/TCI.tif)
is Sentinel-2B L2A, 37UDB, 10 m, from the [Element 84 COG archive](https://registry.opendata.aws/sentinel-2-l2a-cogs/).
[Copernicus terms](https://dataspace.copernicus.eu/terms-and-conditions)
allow modification and redistribution with credit. This view is five days
after the flight. Local clouds and cast shadows were softened with nearby
samples. Field boundaries, road bends, river banks, pavement and vegetation
were read visually against a 500 m grid in the runway frame. Narrow paths,
row directions, villages, structures and heights are approximations, with
possible tens to hundreds of metres of error. The report controls above
take priority. Its chart and photos remain reference only.

The v2 albedo covers x = -7000..7000 and station = -3000..15000 m.
For station s and right offset x use EPSG:32637 metres

    E = 444990.373 + 0.73968880 s - 0.67250186 x
    N = 6157893.012 - 0.67250186 s - 0.73968880 x

This two-point fit gives zero threshold residual by construction. Compared
with independently projecting the two site coordinates as WGS84, residuals
are 6.2 m at impact and 6.8 m at rest, before pixel and datum uncertainty.
These are transform consistency checks, not survey accuracy. Samples use
the containing TCI pixel. After colour balancing and a 0.62 pixel blur,
floodplain-v2.bin stores 256 RGB triples followed by 1400 × 1800 byte
indices with increasing station. The layout pins the raster by length and
SHA-256. The v2 manifest in turn pins the layout. No online tile access.

Field sections are [x, near, far] with linear interpolation. The old four
corners above apply only to v1. In v2 the maize starts at 8560 m near
x = -500, but at 8700 m near x = -800. The transverse channel and road
crossing retain the estimated stations on the approach. Their ends taper.
The river uses centre samples with perpendicular half widths. Sun direction
approximates an easterly August morning. Stalk compression is a visual
envelope around the body and nacelles. Soil marks use loaded contact
samples. Replaying the guided controls can produce a different first
contact part, slide distance and heading from the investigation.

## UUBW 2019 v3

This edition uses the same dated Sentinel acquisition, horizontal fit, event
coordinates and field survey constraints as v2. The edition is for the
historical mission only. Its 12/30 chart is independent of operational taxi
graphs. The short diagonal strip and its service branches are visual pavement.
The five right exits (stations 220, 1320, 2280, 3330 and 4390 m), breaks in
the parallel and research aprons were re-read on the TCI grid. Bright cloud
obscures part of the southern taxiway. Its continuity, widths and all lights,
stand lines and holding points are estimates. No surveyed lighting plan is
claimed. The apron and hangar rectangles, bridge on the access road, road
centre lines and tree belts are interpretive traces. Residential positions
use the brightest roof-like 10 m pixel per 50 m cell inside selected built-up
areas. This can miss darker buildings or detect a bright road. Individual
extents, orientations, uses and heights are inferred. These are game
obstacles, unsuitable as a building inventory or for navigation.

Rebuild with Python 3.11, passing local downloads of
[N55E038](https://s3.amazonaws.com/elevation-tiles-prod/skadi/N55/N55E038.hgt.gz)
and [N55E037](https://s3.amazonaws.com/elevation-tiles-prod/skadi/N55/N55E037.hgt.gz)
in that order to [edition.py](edition.py). It checks both input hashes and
writes the new layout and manifest. The self-hosted surface contains modified
Copernicus Sentinel data 2019. Heights use [Mapzen Terrain Tiles](https://registry.opendata.aws/terrain-tiles/),
Skadi, WGS84 one arc-second posts. Global GMTED2010 and SRTM terrain
data courtesy of the U.S. Geological Survey. See [source attribution](https://github.com/tilezen/joerd/blob/master/docs/attribution.md).
The regional [SRTM source](https://www.usgs.gov/centers/eros/science/usgs-eros-archive-digital-elevation-shuttle-radar-topography-mission-srtm)
is February 2000, EGM96 orthometric metres. The composite has no local
per-pixel epoch or vertical transformation to the MAK chart. Only regional
relief is inferred from it. Bilinear resampling yields the following check
in metres before grading.

| Point | DEM | Chart or site | DEM minus control |
|---|---:|---:|---:|
| 12 | 118.0 | 122.2 | -4.2 |
| 30 | 109.6 | 114.5 | -4.9 |
| Impact | 104.0 | 105 | -1.0 |
| Stop | 104.3 | 105 | -0.7 |

The 281 × 281 decimetre array spans ±35 km at 250 m spacing. Inside
x = -2750..4000 and station = -2250..10750 the chart profile, floodplain,
embankment and transverse channel take priority. A 1 km transition joins
the regional elevations. Two central 10 km tiles contain the high detail
insert including the 9.82 km stop, slide and reverse view. The other 47
remain resident for camera turns. Ground under the bridge remains water.
The deck and piers are solid obstacles, with graded road approaches.
Buildings and trees use conservative bounding boxes. Paint, glass mullions,
roof trim, lamps and crop effects are decorative. The maize contact model,
recorded track and reversible compression are unchanged.

### 2019 v4 crop overlay

The v4 manifest pins `public/assets/history/ural178/fields-v4.json`. Its
`base` pins the v3 layout by SHA-256, including DEM, 2019 Sentinel image
and infrastructure. Keep both immutable for replay. The first polygon
follows v3 maize sections, the next four reuse the original drill parcels.
Additional polygons are visual estimates of coherent agricultural blocks
on the 10 m image, grouped where individual strips are ambiguous. They
include the departure corridor, river bends, western plots and fields
beyond the stop visible on pullback. No agricultural survey or cadastral
accuracy is implied. The regional DEM outside the image has no mapped
fields. Crops other than the impact maize, drill directions and plant
dimensions are artistic estimates.

Ring vertices use [right, station] in metres. For image pixel coordinates
(i,j) the upper left corner is [-7000 + 10i, -3000 + 10j]. Angle is the
row normal measured from right towards increasing station in degrees.
Crop profiles give row spacing, along-row step, minimum and maximum
height in metres. Earlier plots win overlaps after removing water, paved
surfaces, roads, drainage and solid footprints. Ground shading samples
the same classification at photo texel centres. Exact coordinates drive
plant roots and contact. The four overlapping geometry bands end at
56, 170, 540 and 1600 m. The last ridges taper into the regional image.
