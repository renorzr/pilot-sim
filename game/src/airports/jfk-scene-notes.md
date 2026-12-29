# JFK exterior scene

The scene is original MIT game geometry built on the separately licensed OSM airport plans. No photographs are bundled. It retains source terminal outlines rather than replacing the terminal complex with generic rectangular blocks. Terminal 4 has shallow repeating silver roof bays and dark blue-green glazing; the other source concourses use pale silver roofs. Source passenger bridges are modelled as low-cost static geometry. No static aircraft obstruct the departure stand.

Primary visual references inspected:

- [JFK Airport: Terminal 4](https://www.jfkairport.com/explore-jfk/terminals/terminal-4), including its [official exterior photograph](https://s7d9.scene7.com/is/image/panynjaviation/T4-exterior-new?wid=1200): pale metallic barrel roofs, blue-green curtain walls and the concrete air-traffic-control tower with offset box-like cabins.
- [TWA Hotel official gallery](https://www.twahotel.com/photos), including [Property1.jpg](https://www.twahotel.com/sites/default/files/2019-07/Property1.jpg): Saarinen's upturned white shell roof and dark glazing. The TWA model is an original exterior interpretation, not a reproduction of structural drawings or interiors.
- [Port Authority airport statistics and general information, 2024](https://www.panynj.gov/content/dam/airports/statistics/statistics-general-info/annual-atr/ATR_2024.pdf), identifying the 321-foot control tower and preservation of the historic TWA Flight Center.

Facade subdivisions, roof sections, roof bays, landmark shell dimensions and passenger-bridge equipment are simplified visual estimates. Heights use source tags when present, with documented defaults otherwise. Source features named “New Terminal” or explicitly tagged construction/proposed are excluded from the detailed operating-terminal model. Source inclusion is not a statement of current terminal availability. The selected flight uses the active runway frame.

All geometry is static and normalizes position/normal/UV/index attributes for the owner's existing material-batching pass. Roof triangles are explicitly wound upward. Source apron surfaces use the shared ground-layer offsets, and the builder returns `excludeFeatureIds` for custom landmarks so the generic world does not place a second box over them.


The regional integration adds original source-clipped rooflights, modest HVAC
services, clad bridge sections, framing and cast/received local shadows.
These construction details are estimates. The T4/TWA/tower/bridge plans and
stand 9 clearance remain source-based. Regional geometry, NAIP resolution,
dates and model retention are documented in [city notes](data/JFK-CITY.md).

## T8 airside identification and scale

The right-hand windshield crop matches taxiway A (way/46932759) looking
towards the end of Terminal 8 Concourse B (way/284907691). The lower building
on the left is Concourse C (way/284907690, tagged “Terminl 8”). Both are
needed to reproduce the step in the skyline. The match uses the two roof
profiles, the double bridge silhouette and the bend in the centreline.
The image does not establish the aircraft's assigned stand.

| Gate node | Bridge way | Parking lead-in way | Reference |
| --- | --- | --- | --- |
| 4622802223 | 1011542036 | 1011515852 | 1 |
| 4622802222 | 1011542035 | 1011515853 | 2 |
| 4622802224 | 1011542039 | 1011515851 | 3 |
| 3666169494 | 1011542110 | 1011515861 | 33 |

- [Port Authority T8 environmental assessment, October 2019, existing site plan, p. 53](https://www.portauthoritybuilds.com/content/dam/port-authority/about/studies-and-reports-pdfs/t8-improvements-with-fonsi-rod.pdf#page=53)
  locates the detached gallery and 30-series gates. The project overlay on
  the following page describes proposals.
- [Airways, 26 April 2026, T8 photo report](https://www.airwaysmag.com/new-post/new-york-jfk-terminal-8-transformation),
  [apron view through the curtain wall](https://cdn.prod.website-files.com/65c26eeea7cdaa706d97a75c/69e9402f83745f96ec373d1c_IMG_9627.webp).
  The image shows the number 39 on a light panel, accordion hood, light metal
  bridge sides, deep window grid, horizontal rails and pale roof edge across
  the apron. Publication date only. The geometry of B1–3, exact subdivisions,
  indoor lighting and vertical proportions are estimates using those cues
  and the bundled OSM heights. Gate labels come from coincident gate nodes
  with a nearby matching parking reference. Ambiguous variants stay unsigned.

For a repeatable scene check use the default 22R coordinate frame in metres.
The fitted A320 reference position is (1953.7, 2.8, −1715.5), local yaw
2.515 rad (about 354.7° true), zero pitch/roll. The cockpit camera eye is
(1962.0, 5.1, −1705.0), pitch −0.021 rad. Use 36° vertical FOV, focal length
1380 px, principal point (200, 326) in the 1200 × 445 crop. The exterior
camera looks from (2040, 11, −1535) to (2040, 10, −1457) at 40° vertical FOV.
These are isolated rendering poses. The connected departure starts at
stand 9 by T7 (way/1011116770). The 13R departure takes parallel taxiway B.
The MB exit from 13R joins A in the direction shown here. In an isolated
rollout from 1910 m down 13R at 7 m/s the test pilot passes within 0.7 m
of the fitted reference position at about 181 seconds.

Each apron wall follows the original ring, including T4's roof subdivisions.
The frame and interior mask share UVs and use filtered mipmaps. Only the
lounge mask and the sign faces receive night emission. A short-range
apron light placed from the final leg of the gate 1 lead-in illuminates
the bridge sides and service deck. Its height, reach and colour are
visual estimates. The deck follows the
bridge axes, including shared pivots. A short fixed connector closes the
gap from way/1010408720 back to the T5 wall along its first segment.
JFK's operations plan has no moving bridge links. No flight, parking, tug
or camera anchors are written by this builder.
