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
