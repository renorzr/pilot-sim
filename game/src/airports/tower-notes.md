# Route control towers

Locations use the bundled OSM extracts (© OpenStreetMap contributors, ODbL)
and the existing airport models. Each row identifies one rendered tower.
Coordinates are longitude, latitude in degrees. Levels in metres MSL are
from the default game frame, rounded to 0.1 m. The last column gives the
centre of the primary glazed deck and the obstruction lamp level. The lamps
sit 0.45 m above the mast, dome or roof vertices. Values describe game
geometry, including estimated heights. They are unsuitable for navigation.

| Field | Source | Longitude, latitude | Ground | Cab / red | Model |
| --- | --- | --- | ---: | ---: | --- |
| PKX | way/729423812 | 116.407022, 39.503136 | 23.2 | 88.2 / 104.6 | Daxing west, octagonal |
| PKX | way/814584229 | 116.416492, 39.523322 | 23.3 | 88.3 / 104.8 | Daxing east, estimated site |
| HGH | way/1177045534 | 120.424768, 30.233845 | 6.7 | 66.7 / 77.2 | Xiaoshan, flared collar |
| SIN | way/173010406 | 103.989334, 1.359169 | 6.7 | 67.4 / 85.2 | Changi, three rings and radome |
| KIX | way/405047733 | 135.237685, 34.433620 | 1.8 | 83.8 / 94.3 | Kansai, square shaft over mapped block |
| JFK | node/5561856349 | -73.781301, 40.642514 | 4.0 | 94.4 / 110.9 | JFK, two offset rectangular cabs |
| LAX | way/534332717 | -118.403822, 33.944000 | 28.7 | 109.0 / 124.9 | LAX, central FAA tower and aerial |
| LGA | way/647215656 | -73.873649, 40.773352 | 6.7 | 69.7 / 75.2 | JFK scene, tapered twelve-sided shaft |
| CTU | way/588616650 | 103.955015, 30.578255 | 512.4 | 575.9 / 580.8 | Shuangliu, L-shaped footprint |
| CTU | way/1352940138 | 103.952522, 30.569994 | 512.4 | 557.9 / 562.8 | Shuangliu, round 50 m tower |
| SHA | way/1576039982 | 121.326406, 31.187927 | 3.3 | 44.3 / 49.7 | Shanghai, estimated octagonal tower |
| PVG | way/469352132 | 121.802238, 31.143693 | 3.7 | 78.7 / 84.1 | Shanghai, west, named 塔台 |
| PVG | way/958378356 | 121.831555, 31.142410 | 3.7 | 62.7 / 68.1 | Shanghai, east, aircraft_control |
| HKG | way/1340966757 | 113.915056, 22.323500 | 8.2 | 95.6 / 102.6 | Surveyed structures, north |
| HKG | way/280219259 | 113.921000, 22.311917 | 8.2 | 54.6 / 61.6 | Surveyed structures, backup |
| HKG | way/393439479 | 113.921333, 22.310583 | 8.2 | 79.7 / 86.7 | Surveyed structures, main |

## Source and modelling limits

* Daxing retains the two existing tower designs. The west polygon is
  labelled TWR(W). The [east tower and operations building](https://m.bjnews.com.cn/detail/159911732515894.html)
  are represented by the midpoint of the mapped 大兴空管中心 complex.
  The extract has no individual east shaft tag. The point is approximate.
* The Hongqiao extract contains two nearby unnamed man_made=tower outlines.
  The model uses the northern one adjoining office way/1576039983 as an
  estimate. The second outline has no independent ATC designation. The
  [apron lighting study](https://www.cqlite.com/uploads/42888/files/High-Mast-Light.pdf?rnd=22)
  gives an approximate 46 m height. Pudong heights and all three profiles
  are visual estimates. LaGuardia uses the tagged 68 m height.
* JFK and LaGuardia suppress the corresponding full-height building envelopes
  way/284907735 and way/284852152. The latter appears in the LaGuardia
  supplement. Shanghai has both fields in both frames. The projection and
  terrain samples always belong to the current runway frame.
* The source Shuangliu L-shaped building has a 68 m estimated height. Its
  centre falls over a courtyard, so the aggregate sits over the elbow.
  Both outlines remain shared with contact queries. Hong Kong uses the
  [existing CAD obstacle positions and tops](data/HONGKONG.md) and the
  exact tier outlines. Only the resident mesh cache key changes for
  layouts with independently rendered towers.
* Previously the glazing either shared terminal materials, was baked into
  the building colours, or (at JFK) did not respond to night. The new
  emissive masks retain dark bays and reflective surfaces. Shaft lighting
  falls off at both ends. No dynamic lights are added. Each cab keeps
  its mipmapped surface while one aggregate point fades in from 900 to
  2400 m. Both that point and the steady red lamps fade out over
  10.5–16.5 km with atmospheric attenuation and depth testing.
