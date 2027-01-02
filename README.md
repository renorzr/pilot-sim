# Pilot Sim · Yunji

**[Play online](https://renorzr.github.io/pilot-sim/) · [简体中文](README.zh-CN.md) · [MIT License](LICENSE)**

An A320-inspired airliner game for the browser: cockpit and exterior views, live instruments,
real-time 3D scenery, simplified flight physics and 18 A320 lessons with one optional challenge.
Switch the entire interface **and pilot/tower recordings** between Chinese and English. Chinese voices are selected from E, G, H, J and Xiaoxiao. One pilot stays with the flight; departure and destination controllers are selected independently and may match each other, while remaining different from the pilot. Pilots sound dry inside the cockpit and use live VHF outside; controllers always use VHF. English retains its existing voice profiles.

![Cockpit, instruments and English radio captions](docs/images/cockpit.png)

This is a browser flight game with synthetic aircraft performance. Training
uses fictional terrain; the real airport scenes use public geography and simplified
buildings/procedures. It is not a certified simulator or an aircraft operating guide.

## Three stages

- **Flight Training**: 18 A320 missions in three stages. Training starts at 0/18. Airline and historical records are preserved.
- **Airline Operations**: Eleven airports — Beijing Daxing, Hangzhou Xiaoshan, Singapore Changi, Osaka Kansai, New York Kennedy, Los Angeles, New York LaGuardia Chengdu Shuangliu, Shanghai Hongqiao, Shanghai Pudong and Hong Kong Chek Lap Kok — connected by 110 directional flights on an offline world map, plus 22 standalone airport practices. Select a route, choose an available aircraft with the arrows or list, then set flight conditions. Drag to rotate the preview. Switching models restores Cloudline Air colours. Going back keeps the current appearance. Best scores are recorded per model. A380 is currently unavailable at LaGuardia and Hong Kong’s Code E N24 stand; training and historical missions retain their authored aircraft.
- **Historical Scenarios**: US Airways 1549 — manage a bird strike, fly a continuous Hudson River ditching and organize evacuation. Qantas 32 — assess engine and system damage, return to Changi 20C, stop on the runway and coordinate safe disembarkation. QF32 offers fixed historical damage and seeded random challenges with separate records; stage retries preserve damage. Both scenarios include guided/challenge modes, unscored final-approach practice and original bilingual crew recordings. Sichuan 8633 adds an A319 windshield-loss scenario with immediate buffeting, a retrieve/drag/hold oxygen-mask task, separate hypoxia and cold exposure, snow-covered terrain and a manual diversion to Shuangliu; see [scope and sources](docs/HISTORICAL-SICHUAN8633.md). See [QF32 scope and sources](docs/HISTORICAL-QF32.md).

Flights and airport practices share one Pacific-centred world map. Select a
city, then choose an airport from a dropdown if several are available; a city
with one airport selects it directly. Pick two airports in sequence to set departure and destination; the next
pair starts a new route. The airport card opens takeoff/approach practice.
Confirming or swapping both endpoints fits the route to the map. Great-circle
routes cross the date line correctly; route focus includes polar arcs. Flights
start with an aerial view of the airport and automatic pushback from the stand.
For all ground starts, including U6 178, flaps start retracted. Use F / Shift+F
to extend or retract them one step at a time. Set spoilers (B), autobrake (M)
and autothrust (U) as needed where available. Skipping taxi keeps your selections.
Select departure and arrival runways independently; see [multi-runway coverage and exit signs](docs/MULTI-RUNWAY.md) for route limitations.

Taxi manually or skip to the runway-external holding point; entry, lineup and
takeoff still require separate clearances and manual control.

| Airport | Code | Playable runway |
| --- | --- | --- |
| BEIJING DAXING | ZBAD / PKX | 01L、11L、17L、17R、19R、29R、35L、35R |
| HANGZHOU XIAOSHAN | ZSHC / HGH | 06、07、24、25 |
| SINGAPORE CHANGI | WSSS / SIN | 02C、02L、02R、20C、20L、20R |
| OSAKA KANSAI | RJBB / KIX | 06L、06R、24L、24R |
| NEW YORK KENNEDY | KJFK / JFK | 04L、04R、13L、13R、22L、22R、31L、31R |
| LOS ANGELES LAX | KLAX / LAX | 06L、06R、07L、07R、24L、24R、25L、25R |
| NEW YORK LAGUARDIA | KLGA / LGA | 04、13、22、31 |
| CHENGDU SHUANGLIU | ZUUU / CTU | 02L、02R、20L、20R |
| SHANGHAI HONGQIAO | ZSSS / SHA | 18L、18R、36L、36R |
| SHANGHAI PUDONG | ZSPD / PVG | 15、16L、16R、17L、17R、33、34L、34R、35L、35R |
| HONG KONG CHEK LAP KOK | VHHH / HKG | 07L、07C、07R、25L、25C、25R |

In a positive climb, retract the gear; above 500 ft select CL with L. Follow
ND/FD along runway heading, then turn onto the destination route at the safe
turn point. Complete the initial departure in order, then continue flying to the
destination. Short transfers such as LGA–JFK retain terminal clearance; longer
routes climb, cruise and descend under ND/FD guidance. **Skip remaining flight**
is an optional player action once stable. Destination scenery prepares in the
background; a continuous arrival preserves the aircraft's physical state and
camera. Follow the arrival route to final, arm APPR, configure and land. A
go-around continues the same flight. Vacate at taxi speed and follow ground
navigation to the assigned stand, or choose **Skip remaining taxi** after
clearing the runway. The crew handles shutdown; the flight ends on stand. AP1 is
optional. Routes are simplified game procedures rather than operational charts.
[Continuous flight and current scenery limitations](docs/CONTINUOUS-FLIGHT.md).

Both runways, lighting and events default to random independently. With random lighting, day and night are equally
likely. Flights with a displayed duration of up to 180 minutes use the same
time of day at both airports. Longer flights draw independently for each airport.
You can specify day or night with events on or off. Editing a briefing retains unchanged, valid results.
Lighting draws do not count toward the event limits or change event probabilities.

With random events enabled, each flight draws one level 1 event (100%) and independently draws up to one event each at levels 2 (40%) and 3 (20%).
Events can overlap during climb or final approach. Press C to acknowledge
each alert. The procedure panel keeps active instructions visible. Level 1
disconnects allow re-engagement. Level 2 failures require manual control.
Go-arounds and checkpoint retries retain the flight plan and event draws.

During an active level 2 or 3 event, the procedure panel offers a return or
diversion when altitude and remaining power allow. On final, go around and
climb first. The game models no fuel range and considers the origin and nearest
compatible alternate within 180 km. Returns, diversions, jammed-flap emergency
landings and unpowered forced landings require a safe touchdown and stop on
the runway. They are recorded separately without credit for the original route.

Airline Operations also monitors sustained route deviations: beyond4 km for120 simulation seconds,8 km for45 seconds, or12 km for15 seconds fails the flight. The ATC panel shows distance and remaining time; normal fly-by turns have a grace period and terrain avoidance takes priority.

Airport showcases play in both cockpit and exterior views. Standalone airport
landing practice starts with a 10-second preview while flight physics stays
paused. Pause or skip the preview, then return to your selected camera view.

All eleven ordinary airports use real runway endpoints, OSM footprints and Mapzen/USGS terrain.
Building detail and navigation procedures are simplified. Headings are true and
altitudes are displayed above mean sea level. Data keep their own licenses; see the
[pack notes](game/src/airports/data/README.md) and
[Xiaoshan data notes](game/src/airports/data/XIAOSHAN.md) and [Changi data notes](game/src/airports/data/CHANGI.md). Local source progress
does not imply that the public game has been updated.

Hong Kong defaults to the modern three-runway layout. Two historical airport
practices load independent 2010 scenery and navigation: historical 07L is the
old north runway, now 07C, with no modern third-runway reclamation. These are
airport practices, not CX780 engine-failure recreations. See the dated sources,
precision and limitations in [Hong Kong notes](game/src/airports/data/HONGKONG.md).

## Quick start

Requirements: **Node.js 22.12+**, npm and Git with symlink support.

```bash
git clone https://github.com/renorzr/pilot-sim.git
cd pilot-sim/game
npm ci
npm run assets:pull
npm run dev -- --host 127.0.0.1 --port 5173
```

Open **http://127.0.0.1:5173/**. Click a lesson, read its briefing and start flying.
The assets and both radio packs are included; normal gameplay needs no API key,
account, external speech service or installed system voices.

`game/public/assets` is a relative symlink to `../../public/assets`. Preserve it
when cloning or copying the project, particularly on Windows.

## What you can fly

| # | Lesson | Objective |
| --- | --- | --- |
| 01 | Ground taxi | Follow the van at Daxing and brake for 3 seconds within 12 m before the hold |
| 02 | Normal takeoff | Accelerate, rotate, retract gear and establish a stable climb |
| 03 | Aircraft handling | Hand fly turns, climbs and descents through six blue gates in order |
| 04 | Speed and altitude | Manually hold 200 ±10 kt and 3,000 ±120 ft MSL for 160 seconds |
| 05 | Basic landing | Flare from a stable final, touch down and stop on the runway |
| 06 | Aborted landing and go-around | Select TOGA within 10 seconds of the 800 ft command, clean up and climb steadily to 3,000 ft |
| 07 | Autopilot basics | Engage AP1, set heading, altitude, speed and vertical speed, then hand-fly |
| 08 | Full ILS approach | Capture LOC/G/S, complete checks and pass both stability gates |
| 08 + | ILS signal loss | Recognize lost guidance and complete a visual landing |
| 09 | Full traffic circuit | Fly all five legs continuously, then land and stop |
| 10 | Night landing | Identify lights at Changi 02L and assess visibility at 200 ft |
| 11 | Crosswind & wet runway | Correct drift, align touchdown and manage braking |
| 12 | Rain & fog decision | Go around without visual reference, return as weather improves and land |
| 13 | Rejected takeoff | Respond to degraded braking, select idle and stop on the runway |
| 14 | Autothrust failure | Release THR LK, manage thrust manually and land |
| 15 | Flap jam | Use actual CONF 2, revised speed and the landing checklist |
| 16 | Approach windshear | Escape or avoid the encounter, clean up and climb steadily above 2000 ft for 5 seconds |
| 17 | Engine-out return | Handle a takeoff engine failure and return on the remaining engine |
| 18 | Dual-engine glide | Manage energy and configuration for an unpowered landing |

Choose any lesson. The browser remembers your selection, best scores and stars.
The first unfinished lesson is recommended until you finish all 18.
The new curriculum starts at 0/18 even if you have earlier training scores.
Airline, airport practice and historical records are preserved.
Only whole-lesson passes count toward completion. Phase practice and the optional
challenge are excluded. Landing lessons require a runway landing and full stop.
A go-around in 05 leaves the landing objective incomplete. In advanced landing
lessons, follow the coastal return for another approach after a go-around.
Phase retries do not replace whole-lesson records.

The optional ILS loss challenge in 08 has its own score. Mission 12 starts established on final. Go around at 200 ft without visual reference, climb to 1200 ft and fly the short return. Lessons 05 and 06 also begin on a configured final. The remaining approach presets start **off the runway centerline, gear up, flaps 0**, so you
prepare the approach yourself. FD provides guidance. AP1 is optional. A/THR
controls engine output separately from lever position. Failed equipment stays
failed through a go-around and return.

![Training selection](docs/images/lessons.png)

## Controls

Play in portrait or landscape. Rotating releases held controls and preserves thrust, flight or replay progress, and pause state. Tap **Instruments** to expand or collapse the panel.

| Input | Action |
| --- | --- |
| ↑ / ↓ | Push nose down / pull nose up |
| ← / → | Roll left / right; use opposite input to level |
| Shift + arrows | Fine control |
| Tap a cockpit instrument on mobile | Open its live view. Use the controls inside, tap another panel or its tab to switch, and tap × to close. |
| Drag the sidestick pad | Mouse/touch pitch and roll |
| Q / E | Rudder left / right; assistance is on by default |
| W / S | Increase / decrease thrust lever |
| Z / L | IDLE / CL |
| Go Around button | On a normal approach or after touchdown, click for a go-around or touch-and-go. You can also hold W or move the lever to TOGA. |
| F / Shift+F | Move the flap lever one detent. Airbus departures start at 0. Select the takeoff setting before the roll. |
| G | Landing gear |
| I / A | Arm APPR / toggle AP1 |
| D / U | Flight director / autothrust |
| B / M | Arm ground spoilers / cycle autobrake |
| C | Acknowledge a fault, then confirm the landing checklist |
| V / Space | Reverse after touchdown / hold wheel brakes |
| 1 / 2 | Cockpit / exterior view |
| Hold Tab in the cockpit | Look outside without flight controls or instruments. Drag to orbit and release Tab to return. |
| Drag empty scenery / wheel or pinch | Orbit camera / exterior camera distance |
| P / H | Pause / help |
| 7 7 0 0 | Export diagnostics within three seconds |
| K | Retry this phase. Use the restart button to restart the whole lesson. |
| X | 2× simulation above 1000 ft, outside a go-around |

In a menu, during flight, while paused or during replay, press **7 7 0 0** within three seconds outside text fields. On touchscreens, choose **Export diagnostics** in Settings or Pause, or tap the download icon in the flight or replay toolbar. The browser saves up to 60 seconds of local samples and events as a ZIP containing `summary.json` and `timeline.json`, with compact JSON as a fallback. The file stays under 1 MiB. Nothing is uploaded and playback continues according to its current pause state.

On a phone, touch anywhere in the translucent pad to set the center for that drag.
Push up to lower the nose, pull down to raise it, or move sideways to roll or steer
on the ground. Diagonal drags control both axes, even beyond the pad. The line
tracks finger travel. The crosshair and percentages above show actual stick
deflection after smoothing. A second finger can move the thrust lever or hold the brakes.
Releasing the stick leaves the thrust lever in place.

Releasing the stick or arrow keys centers the **stick**. Use opposite input to
reduce bank. Pause, help and loss of focus clear held controls.
When the page is hidden, flight pauses and speed returns to 1x. Choose
**Resume flight** on return. Cloudline requests a screen wake lock during
flight if supported. See the [phone installation and acceptance steps](docs/PWA.md).
Holding the acceleration
control displays the 2x/4x/8x drag stops and highlights the selected rate.

## Aircraft views, weather and sound

- **Exterior aircraft:** original animated airliner with actual gear, flaps, spoilers, steering, control surfaces and independent engines. Exterior view follows from behind with a level horizon by default; drag to orbit and double-click to return behind the tail, including while paused. New flights and retries start in the cockpit. Pushback uses an exterior camera until taxi begins.
- **External instruments:** compact flight/engine/configuration data, the same physical controls, and optional live PFD/ND/FCU. Camera changes preserve the aircraft and mission.
- **PFD / ND / ECAM / FCU:** live flight data, vertical speed, ILS deviations,
  engine N1, actual gear/flap positions, targets and autoflight controls.
- **Airbus FCU** uses amber windows. Press SPD to switch speed modes.
  Dashes and a dot indicate managed speed or heading. ALT keeps the selected
  MSL altitude. V/S shows the active vertical command in ft/min when available.
  The power button beside V/S blanks the panel and preserves targets and modes.
- **Shared terrain:** the displayed terrain also drives collision and terrain
  warnings. Stall alerts derive from angle of attack and actual flap position.
- **Independent engines and wind:** spool delay, asymmetric thrust, air-relative
  forces, gusts, windshear and wet-runway braking affect the flight model.
- **Radio:** event-driven pilot/tower exchanges, responsive ATC reminders,
  captions, radio static/PTT effects and priority safety calls.
- **Aircraft sound:** engine sound responds to actual engine state; reverse
  amplifies that same engine sound. Main/nose touchdown sounds scale with contact.
- **Cockpit motion:** touchdown, rolling and turbulence effects with persistent
  standard/reduced/off settings. Visual motion does not change flight physics.

Use **EN / ZH** at the top right to switch menus, briefings, instruments, help,
checklists, warnings, captions and recorded radio. The choice is saved. Switching
midflight keeps aircraft state and progress, replaying the current transmission
in the chosen language. Standard height and safety callouts remain in English.

## Build and test

From `game/`:

```bash
npm run test:flight
npm run build
npm run test:sites
npm run preview -- --host 127.0.0.1 --port 4173
```

The flight suite covers complete lesson flights, failure persistence, terrain,
controls, communications and localization. The static hosting adapter has its
own additional checks; the test commands report current totals.

Deploy **`game/dist/client/`** to a static web host. The build also creates
`dist/server/index.js` and `dist/.openai/hosting.json` for the optional hosting
adapter. Deployment, browser checks and optional speech regeneration are
covered in [Development](docs/DEVELOPMENT.md).

The public playable site is hosted entirely on **GitHub Pages** at
**https://renorzr.github.io/pilot-sim/**. Pushing `main` runs the Pages workflow:
install, tests, a build using the project URL prefix, then deployment. Images,
3D textures and both radio packs are served by GitHub.

## Project layout

```text
game/src/                 React UI, Three.js world and Web Audio
  aircraft/               Original animated airliner asset loader
  views/                  Independent camera rig, terrain/building avoidance
  sim/                    Force-integrated aircraft, controls, engines and weather
  missions/               Lessons, circuit/return routes and completion criteria
  comms/                  Radio scripts, timing, playback, priority and ATC feedback
  i18n/                   Shared Chinese/English presentation layer
game/tests/               Flight, hosting and localization tests + fixtures
public/assets/            Runtime images, recorded radio and shared safety callouts
ops/                      Browser checks, speech generation and deployment helpers
docs/                     Development guide and screenshots
```

See [PHYSICS.md](PHYSICS.md) for equations, state conventions, update flow and
model limits. The model uses fixed 100 Hz physics ticks. Guidance commands the
same attitude servos as manual control; it does not move the aircraft directly
or create thrust for failed engines.

## License and credits

[MIT](LICENSE) © 2026 renorzr. Dependency notices are in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md); original aircraft, generated image and speech
provenance is documented in [ASSETS.md](ASSETS.md). This is an independent project
and is not affiliated with Airbus or an airline.

## Singapore Changi

Fly Runway 02L from real T3 stand A16. The scene includes source-based terminal footprints, Jewel’s glass dome, the classic control tower, three runway strips and an island-aware coastline. Other runway strips are scenery. The short V / V9 / W8 departure keeps ground play compact. Airport procedures, clearances and the final lineup alignment are simplified game choices. See [Changi source notes](game/src/airports/data/CHANGI.md).

## Global airport network

Kansai adds its artificial airport islands and long silver terminal, Kennedy its
terminal complex and Jamaica Bay coastline, and LAX its terminal area, Theme
Building and Pacific coast. Each has an independently sourced DEM, real stand and
curated ground route, two practices and 40 bilingual dialogue clips. See the
[Kansai](game/src/airports/data/KANSAI.md), [JFK](game/src/airports/data/JFK.md) and
[LAX](game/src/airports/data/LAX.md) data notes for source geometry, licenses and
modelling estimates. All other runway strips remain scenery. The game uses a
continuous geographic navigation and an optional explicit transition; fuel and
long-haul range are not modelled.

## Los Angeles city scenery

LAX includes georeferenced USDA NAIP2022 orthophotos, Dockweiler beach,
1,894,606 source buildings across the 60 km terrain, SoFi Stadium,
Kia Forum and 14 original Downtown towers. Repeated nearby homes share
flat/hip/gable templates with per-building dimensions, orientation and colours.
Complex nearby buildings retain source outlines/courtyards; ordinary middle
buildings share boxes, and distant low homes use source-derived district
massing. Missing heights and architectural details use deterministic estimates.
Nearby roofs share the terrain's bounded high-resolution NAIP cache.

The 160.4 MiB building pack loads only at LAX. Its `buildings-v2.json` manifest
records exact count, packed bytes,
height provenance, spatial coverage and hashes. All middle/distant variants
prepare before flight; detail warms 3.2 km around the camera in every direction.
Prepared model objects/arrays persist until world disposal, so turns/revisits
reuse them. Full source collision data remains resident independently of LOD.
Regional imagery covers the terrain, with nineteen 2048² detail tiles.
The terminal retains its curtain walls, roof services, jet bridges and shadows.
The 2022 imagery and 2026 geometry have separate dates; this is a believable
estimated scene, not a surveyed architectural model. See
[city source notes](game/src/airports/data/LAX-CITY.md).

## Hangzhou Xiaoshan city scenery

Xiaoshan now includes781,740 source buildings across the60km terrain, with
regional apartment/factory/village proportions, shared templates and persistent
near/middle/distant model caches. Dated native10m Sentinel-2 imagery supplies
ground colours, farmland and Qiantang River geography. The53.2MiB building pack
and15.3MiB image levels are entirely self-hosted. Most building heights are
programmatic estimates; the original07/stand251/terminal/DEM and scores remain.
Airport-keyed source geometry feeds contact, camera rays and obstacle warnings.
[Sources, dates and limitations](game/src/airports/data/XIAOSHAN-CITY.md).


Xiaoshan revision 2 samples roof colours inside source footprints at native
resolution, preserving blue/red panels. Conservative vegetation screening
removes stale-looking EAB estimates; every retained footprint/frame/height is
checked against v1. Native 10 m imagery remains a limit on individual roof detail.

## Singapore Changi city scenery

Changi adds 176,208 OSM source buildings across the 60 km terrain, including
apartment estates, landed houses and logistics buildings. Source heights/floors
take priority; missing values and facade colours use stable local estimates.
Shared templates and persistent prepared models reduce repeated loading.
The 13.7 MiB building pack loads only at Changi.

The 12.3 MiB local imagery pack uses cloud-screened 2025–2026 Sentinel-2 RGB
with 10 m native resolution, plus source coastline/island masks. It is a dated
composite, not sub-metre aerial imagery. The original terminal/Jewel/tower plan,
A16 departure and 02L remain intact, with glazed bridge detail and local shadows.
[Source dates, interpretation and rebuilding](game/src/airports/data/CHANGI-CITY.md).

## New York JFK city scenery

Mapped-city airports persist processed building/contact arrays, prepared model
arrays and visited imagery in browser IndexedDB. Later visits restore valid
versions directly; unavailable storage falls back to ordinary loading. This
reduces repeat downloads and CPU preparation while GPU uploads remain necessary.

Large building packs are included as versioned data parts and automatically
restored before tests/build. A fresh checkout needs no separate map downloads.

JFK adds 1,759,833 source buildings across the 60 km terrain, including Queens
housing, Brooklyn and Manhattan towers. Shared residential models, source
heights and persistent prepared caches extend the existing city pipeline.
The building download is 124.2 MiB. Local 2022 NAIP imagery totals 281.5 MiB:
0.6 m native sources become approximately 1.4 m airport / 2.8 m regional detail.
T4 roof services, rooflights and glazed bridges add original architectural detail.
[Sources, resolution and rebuilding](game/src/airports/data/JFK-CITY.md).

## Osaka Kansai city scenery

Kansai adds 1,107,260 OSM/Microsoft source buildings across the 60 km terrain,
with Japanese pitched houses, coastal apartments, warehouses and source-tagged
high-rises. Shared models, advance preparation and IndexedDB restoration reuse
the existing city pipeline. Buildings download as a 75.5 MiB pack.

The 98.5 MiB self-hosted GSI photo levels use approximately 0.99 m airport,
1.97 m coastal and 3.94 m regional tile pixels. Original survey resolution and
capture dates are not exposed by the tile service. Both artificial islands,
coastal holes, silver T1 roof and elevated bridge retain their source geometry;
passenger bridges receive glazing/framing and local sun shadows.
[Sources, interpretation and rebuilding](game/src/airports/data/KANSAI-CITY.md).

## Beijing Daxing city scenery

The Daxing world now extends continuous shared buildings across the full
regional terrain: northern village roofs, apartment estates and logistics blocks
use mapped footprints and source heights or stable estimates. Roof colours come
from actual footprint samples on the self-hosted **2025-10-13 Sentinel-2** mosaic
(native **10 m**). The selected copper/gold terminal, stand 107, taxi route and
runway 17L remain in place. Advance preparation, retained model identities and
processed IndexedDB caches reuse the shared city pipeline.
[Sources, limitations and rebuilding](game/src/airports/data/DAXING-CITY.md).

## Cruise-cut presentation

Player-requested cruise cuts use the selected B camera: cut overhead,
follow for one second, then smoothly roll into a close upward view and fade
at 8.5–9.5 seconds. The aircraft retains its actual pose, measured velocity,
configuration and current airport scenery. Game inputs are locked during the
transition; recorded pilot/ATC dialogue finishes before fade. Destination
preparation begins when the flight is selected, with small corner
progress text. Full black holds until the destination showcase is ready, then
the airport introduction resumes with the player's selected view preserved.

## Source-mapped woodlands

All eight mapped airports now include volumetric woodland scenery from OSM
forest boundaries. Original shared tree models use stable estimated placement,
heights and image-derived colours, with spatial LOD and processed-data caching.
Airport surfaces, roads, water and building envelopes stay clear; tree contact
and camera avoidance use the same source stands independently of visual LOD.
This pass covers mapped woodland areas, rather than every street or garden tree.
[Sources and implementation](game/src/airports/data/WOODLANDS.md).

LaGuardia shares NYC scenery with JFK and US1549. Select New York on the map,
then choose JFK or LGA from its airport dropdown. [LGA sources and operations](game/src/airports/data/LGA.md).

## A380 Aircraft Practice

Fly the A380-800 in Airline Operations and the Qantas 32 historical scenario. Its original double-deck exterior has four engines and 22 wheels, with reverse on the inboard engines only. It uses its own handling preset and the shared simplified cockpit. See [A380 notes](docs/A380.md).

Cold local builds require ossutil read access to private generator inputs. Run `npm --prefix game run assets:install` on publishing clones to install the main-branch pre-push hook.

Large scenery and radio payloads use pinned OSS versions. Run `npm run assets:pull` once to prepare the external local cache; tests/builds then run offline. See [asset storage and authoring](docs/ASSET-STORAGE.md).
