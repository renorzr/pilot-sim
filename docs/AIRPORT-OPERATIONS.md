# Ordinary airport apron operations

Ordinary inventories come from the airport registry. A recorded event can supply its own layout-specific plan. Airport layouts are estimates for the game. Stand sources are the bundled airport packs (including OpenStreetMap contributors under ODbL, see ASSETS.md). Livery colours, two-letter marks and vehicles are original procedural geometry. There are no additional asset requests.

## Updating the inventory

After changing stands, apron geometry, runway access or terminal structures, regenerate the modern Hong Kong data with `node ops/compile-hongkong-layouts.mjs` and `node ops/build-hongkong-ground.mjs`. Run `node ops/build-airport-operations.mjs` and inspect the counts. Pass `--check` to compare with the committed inventory. Run `NODE_ENV=test node --test game/tests/airport-operations.test.mjs` and inspect apron and taxi views after changing a layout.

The compiler projects departure, entry, arrival and optional Hong Kong routes into the default runway frame. It reserves all candidate assignments throughout the flight. The 47 m corridor includes a 40 m half-span, the LAX lateral adjustment and a tracking allowance. Additional runway and taxiway buffers protect the other paved routes. A 6 km local search excludes the neighbouring airport in shared data. Each accepted stand keeps its lead ID, centre, forward yaw in radians, maximum wingspan and clearance radius. Conflicting candidates are removed before occupancy is calculated.

Hong Kong retains N24 through N36 for the player. Fixed bridge bearings supply the origin of each moving sleeve, with the other end at the forward left door. The surveyed pier aprons aren't represented by the small outlying OSM apron polygons. Remote stands use those polygons and stairs. The seven player lines are never used as background anchors.

## Simulation and resource ownership

Flight, airport, light setting and layout version determine the inventory sample. `world.stats().operations` reports total, reserved, eligible and occupied counts plus the eligible occupancy ratio and visible batch count. The base includes player positions and accepted background positions only. All projections of the same airport use the same sample. Old ordinary recordings default to seed zero. Historical layouts omit the layer unless they opt in. See [Ural 178](HISTORICAL-URAL178.md) for the v4 event plan.

## Ground dispatch

The inventory compiler also writes `operations-network.json`. Each airport uses its own default runway frame. Each link identifies the stand, the joining OSM taxilane and one exclusive crossing. In version 1 the aircraft path consists of a straight push, a quarter turn (radius and side), and a final straight on the lane. After service the selected aircraft waits for the tug to dock, backs out, stops for disconnect and taxis forward to the join. The separate inbound aircraft uses the join to enter the vacated stand. The transverse service road runs in both directions between road ends at ±half, with a 10 m parking extension at each end, at distance cross behind the stand. All distances are metres. The taxi field contains one active stand and two paths sampled in the airport frame. The first runs from the join to the inbound exit and is traversed in reverse. The second leads to a protected holding position. The compiler searches connected at-grade pavement, avoiding occupied stands, service roads, buildings and runway strips. Each path is rounded and measured before dispatch. The active stand uses the narrow-body fleet for which these routes were checked. The runway queue has capacity one. The departure remains there, the inbound job owns the free stand through parking, and road traffic can then resume. No new flight is dispatched into a full queue. These stand jobs have no runway authority.

Roads are estimated connectors across the airport pack's apron polygons. Projected highway crossings, elevated ways and tunnels do not create joins. Hong Kong's modern midfield strips are estimates from the G201/G205 and G206/G218 pier posts and lanes 422945739 and 393008562. The compiler samples the full swept envelope, scaled wheel tracks, road edges, trailer extensions and neighbouring stands. It prints rejection counts for gaps, pavement, obstacles, runway and player buffers and overlapping blocks. Rejected stands keep local jobs only. The ordinary draw keeps at least one mobile stand in each sample.

The flight owns the 100 ms dispatcher clock and checkpointable block state. A block covers a complete stand movement, its taxi holding space, a shared single-track road and their crossing. Different blocks have disjoint swept envelopes. Requests acquire the entire block in one operation. A dedicated five-metre van serves requests on alternating ends. It drives out and reverses on the same line with a fixed heading. Each leg ends with the entire van inside the parking extension. A due aircraft closes outbound grants but allows the return leg, so the van waits on the side opposite the aircraft turn. Dispatch checks the last displayed service phase before granting a push, then freezes the crew at home until the aircraft returns. There is no partial acquisition or timeout that can invalidate a live lock. Requests are reconsidered every tick.

The player always has priority. Permanent buffers protect the local blocks and runway waiting positions. On shared taxiways the moving aircraft checks the next 50 m against the player sweep. The dispatcher also checks the selected aircraft's adjusted route, all arrival options until turn commitment, and a four-second velocity sweep for deviations. A reservation stops new grants. A vehicle already on a certified crossing can clear its tail, while a projected off-route incursion can still stop the block. A stand that is closing finishes the current wave and holds its next release at the depot. A time cut or changed airport resets the block state. Camera culling and destination warm-up only sample state. Recordings without dispatch state display the seeded local service cycle.

Run `NODE_ENV=test node --test --test-concurrency=1 game/tests/ground-dispatch.test.mjs game/tests/airport-operations.test.mjs` for projection, physical bounds, deterministic contention, checkpoint and drawing checks.

### Runway traffic in airline operations

The dispatcher tracks up to twelve aircraft per airport visit, including
departures climbing away and arrivals stopped outside the strip. Both ends
of a strip use its surveyed ID. Different strips may operate simultaneously
when their swept paths allow it. Half-second samples include the speed
allowance for travel between samples. Intersecting paths require six seconds
of separation, including exit turns and the final parking position.

The first departures can be staged before the gate scene opens. The dispatcher
checks the direct accelerating taxi to the hold or threshold and the explicit
cut to the hold. The cut includes the 0.9 s transition and charges the
remaining taxi distance at 12 kt. An approach uses direct distance to the
threshold. The estimates allow 1.3 m/s² on taxi and 8 m/s² up to 250 m/s
on approach, or a higher observed speed. Release requires more than six
seconds in reserve after climb clearance or a full stop beyond the exit.
The dispatcher checks this deadline on every physics step. It ranks taxi
opportunities by projecting the cockpit direction at rotation along the
remaining taxi bends. Additional departures near the player require an
unseen origin behind the player. Approach traffic begins beyond its draw
horizon. A missed approach leaves committed aircraft moving. The player
keeps the same clearances, guide, reservations and scoring.

Tyre tracks follow surveyed pavement on the tangent turn. The exit must
avoid all possible player routes at the stopping point, other strips, stands,
service jobs and buildings. When no suitable exit fits the window a departure
may still fit. Replay stores the analytic parameters and clocks by activity
ID and shares unchanged samples independently from apron jobs.

For a rendered comparison prepare the local city packs, then run
`NODE_ENV=test node ops/check-runway-movements.mjs prepare kix-out,kix-in after`
and `node ops/check-runway-movements.mjs bundle _ after`. The other cases are
`hgh-out`, `hgh-in` and `lga-in`. Repeat with `RUNWAY_GAME` pointing to the
baseline game tree and the final argument `before`. Serve `qa/runway/` on
loopback port 18084 with prepared `public/assets/` at `/assets/` and CDP on
19333. For example run
`RUNWAY_TIMES=89,90,91,92,93,94 node ops/check-runway-movements.mjs capture kix-out before`
and repeat for `after`. Use a fresh output folder per capture. Times are
simulation seconds from the integrated checkpoint. The driver uses pointer
steering and thrust on taxi, and keyboard controls with 2× time on approach.
Frames include the default camera, cockpit trim and instruments. The log
distinguishes scheduled activities, frustum candidates and pixel differences.
With `RUNWAY_PAIRED=1` the second capture compares matching baseline frames
and uses a separate masked pass when both versions show the same activity.
Use `node ops/check-runway-movements.mjs compare kix-out,kix-in` to verify
matching trajectories and list the candidate patches by ID. A live target
can resume with `RUNWAY_TARGET` and the remaining frame times.
Check the aircraft patches visually too, since async terrain updates can
contribute residual pixels. Count each visible activity ID once per clip.

### Service routes and response vehicles

The compiler derives equipment bays from the bundled parking leads, the selected stand frame and the apron mask. They are estimated local staging areas, not surveyed vehicle facilities. The two end coordinates are front-bumper distances in metres from the stand axis. Local +z points aft. The straight fallback occupies the interval from `dock` through `home + length` on the indicated side. The parking outline is open towards the aircraft. Reversing on a straight track keeps both baggage carts in the same envelope. Adjacent lanes can be used simultaneously. Surveyed Hong Kong contact stands use the pier apron within their private disc. Their bridge side stays clear.

Each network keeps its version 1 aircraft and road links and adds these fields.

- `bays` maps every accepted stand to its equipment lanes. Outside the stand's protected disc the compiler checks both edges, existing strips, neighbouring aircraft, mobile blocks, structures and runway and player buffers.
- `players` is indexed by departure reference. The coordinates are relative to the unadjusted lead so aircraft-specific setbacks preserve the nose clearance. The first five seconds show the airport from above. A single free exterior orbit then follows the aircraft until taxi handoff. Drag and zoom affect this orbit independently of the saved pilot view. Skipping the camera does not affect the crew. The nose van, second unit and optional last unit start at 0.45, 1.85 and 3.25 seconds. The equipment tug pauses after three metres on longer strips. Short lanes finish early. The respective deadlines are 6.1, 6.85 and 7.45 seconds, before the earliest release at 8 seconds. It stays parked during leaving and taxi. Once preparation radio has finished, the gate transition checks all crew positions before changing the stage. The assigned tractor approaches during preparation and finishes coupling by the earliest push clearance. The heading solver constrains the rear axle to roll along the body and derives the steering angles for the front wheels. The player trajectory uses a 5 m/s cruise with two-second acceleration and braking ramps. The time calculation includes angular travel so tight turns slow down. The X shortcut toggles 2× during pushback. Manual taxi starts at 1×.
  Skip pushback seeks once to the last second of braking and never rewinds the stop or disconnect. The aircraft holds still for 0.9 seconds before the tug withdraws clear of the tyre, backs out on an arc and then a straight leg. The departure track determines which side has wing clearance for parking. The player retains the stand until the tug has cleared the route. The tug remains parked in standby after release. Both full and skipped pushback set the same stationary checkpoint and queue the taxi call once. Skip taxi remains independent.
- `response` describes independent, permanently allocated patrol and fire strips. The search follows the departure taxi route for nearby apron pavement. If there is no such strip it reserves space at a static stand and removes that bay from dispatch. Each unit has its own motion and standby clock.
- `priority` preserves nearby occupied positions, a remote bus stand and a mobile aircraft within the original seeded occupancy budget.

An optional numeric `route` is the signed distance in metres along local Z to a parallel service lane. The rear axle follows pairs of tangent arcs. The van at JFK 9 has an `exit` route instead. It reverses until its bumper is 7.5 m from the centreline, stops to change gear and drives forward around a quarter turn. The compiler encloses the full body, including cab swing, at 10 cm axle intervals and checks the surface and nearby obstacles. Reservations cover the full manoeuvre regardless of wave timing. Straight-only strips keep their original clearance checks. The runtime budgets the curved distance, acceleration ramps and any pause before committing to the route.

A seeded stand keeps its team across waves. The three team assignments vary baggage, fueling, catering, boarding, belt, van and tow operations. A remote stand can bring baggage, catering, fuel, a bus and stairs together. Contact stands omit stairs and buses. Vehicles retain identity and heading in the depot. Where a second route fits, successive waves swap which leg uses the parallel road. The seeded phase and dispatcher clock determine the wave, including after restoring a checkpoint. The final 15% of a wave is clear for an aircraft grant. Camera sampling never advances the dispatcher.

Vehicles are culled at their current positions. A 10 m hysteresis band filters camera jitter. Complementary screen-space masks transition wheel and stair detail over 380–460 m, then remove wheels and taper secondary lamps over 870–1030 m. All templates use the same bumper origin, body, payload and trailer geometry. Body and beacon fade together over 2400–2640 m. At night the warning lamps retain a dim phase and scale with distance. `world.stats().operations.vehicles` and `playerVehicles` count submitted vehicles, including possible occlusions. The mesh budgets use the eligible stand count so a later seed or night draw with greater occupancy cannot exhaust an existing batch.

For targeted checks run `node ops/build-airport-operations.mjs --check` and `NODE_ENV=test node --test --test-concurrency=1 game/tests/{ground-dispatch,pushback,airport-operations,airport-presentation,views,ground}.test.mjs` in Bash. The tests include mesh/vehicle extrusion intersections, full berth separation, independent response duty, camera framing and the preparation-to-taxi clock. For an exterior departure review against a running local test instance use `node ops/qa/run.mjs run -- node ops/check-pushback-ui.mjs <url> --crew daxing`. The QA batch captures frames and the rendered crew poses through release with and without the opening overview.

## Arrival stand handoff

Runway exit selection assigns the arrival tractor and a bay alongside the
aircraft-specific stop. The bay and path use the same runway frame as
the arrival route. At Hongqiao stand 410 the pavement and Shanghai scene
also include an estimated 26 m wide service strip beyond the lead. It
provides space to manoeuvre in front of a nose that has passed the mark.

The last 100 m distinguish distance to the line from distance past it.
Handoff requires runway vacation, progress into the assigned lead, at most
12 kt and room to brake. On the final chord the capture area extends
12 m either side of the lead, up to 46 m from the stand. A stopped
aircraft up to 16 m past the mark can also be pushed back. The tug waits
for a complete stop and a clear approach. If a direct pull is too tight,
it can push the aircraft onto the lead, stop and reverse direction.
The same tractor remains visible after release.

For a long nose gear offset on the curved 86B transfer, the moving
handoff checks a predicted stop against the docking planner. This forecast
never grants a tow. Dispatch plans again at the actual stop. When no path
fits, the brakes stay on and the pilot can request a fresh plan. If a
checked straight taxi of 1–4 m can reach a viable pickup, the panel offers
**Move forward slowly and retry**. The tug waits in its bay. Aircraft thrust
and wheel brakes move the aircraft only after traffic clears. A main tyre
already outside the pavement must return, and no tyre on pavement may
leave it. The new pickup and the entire tow must pass the normal checks.

Dispatch reserves the manoeuvre and rechecks remaining traffic at 10 Hz.
A conflicting escort may move to a clear paved position. After three
seconds of blockage an uncoupled tug tries other checked approaches.
If none fit, the aircraft stays braked. Persistent occupancy is rechecked
once per second after 20 seconds and the job resumes when clear.

Use `game/tests/arrival-tow.test.mjs` for the geometry matrix. For the
browser check, run `node ops/check-stand-arrival.mjs prepare sha` or
`prepare lax` from the root, then `node ops/check-arrival-escort.mjs bundle`.
Serve `qa/escort/site` locally with the required aircraft and city assets.
With the project's CDP browser, run
`node ops/check-stand-arrival.mjs normal,deviation,overrun sha` or
`node ops/check-stand-arrival.mjs normal lax`. The optional last argument
overrides the local scene URL. The driver saves screenshots and simulation
samples in `qa/escort`.

For YJ1115 use `prepare hgh` and `normal,deviation,heading,traffic hgh`.
The traffic case approaches the parked escort through steering inputs.
To replay an earlier stopped practice checkpoint, place the recorded state
in `qa/escort/site/stopped.json` and run `capture stopped`. The driver
checks actual nose-gear coupling, release, the parking call and settlement.

## Initial inventory verification

The compiler reproduced 761 eligible stands and 17 reserved player positions. The browser review used the actual game world and surveyed city resources on a loopback static server. One apron view and one low taxi perspective per airport were centred on the occupied stand nearest the departure gate. Geometry checks cover the full inventory, including pairs never selected together in these views. The camera checks are representative views, not an exhaustive visual review of every combination.

| Airport | Eligible | Reserved | Sample occupied | Seed |
| --- | ---: | ---: | ---: | ---: |
| Daxing | 129 | 1 | 93 | 9 |
| Xiaoshan | 48 | 1 | 35 | 4 |
| Changi | 56 | 1 | 40 | 3 |
| Kansai | 21 | 1 | 15 | 6 |
| JFK | 58 | 1 | 42 | 12 |
| LAX | 92 | 1 | 69 | 2 |
| LGA | 13 | 1 | 9 | 3 |
| Shuangliu | 126 | 1 | 92 | 18 |
| Hongqiao | 79 | 1 | 59 | 2 |
| Pudong | 118 | 1 | 84 | 5 |
| Hong Kong | 21 | 7 | 15 | 7 (night) |

### Rendering measurements

The reference renderer and terminal builders came from 369e6cbc. Both versions used the same simulation harness, aircraft, site data, antialiasing and default shadow settings in Chromium 158.0.8127.0 with SwiftShader at 800 × 450. Each cold run opened a new browser. The test waited for world readiness, advanced the simulation in 20 ms steps, warmed each view for three renders including a wait for pending city work, then timed eight rendered frames. The Hong Kong night case used 24 frames per version after the first eight-frame comparison exceeded the cockpit target (5.14%). The revised layer simplifies wheels, windows and tail markings beyond 360 m. GPU readback forced completion on every measured frame. FPS is the reciprocal of mean frame time. Absolute rates reflect software rasterization and do not predict device GPU rates.

Daxing used 107 looking into the terminal (operations fully culled), followed by a 64° panorama from 630 m above the airport datum. Day used seed 9 with 93 parked aircraft and night used seed 15 with 92. The loaded cockpit case used the actual Hong Kong N24 taxi handoff following automatic departure, 15 parked aircraft in each light setting and seeds 4 and 7. The camera used the game cockpit rig without DOM instruments. No flight or ATC state was injected.

Total calls are the renderer counter on the final measured frame. Layer calls count visible instanced batches. Memory deltas compare container anonymous memory and Chromium heap plus backing stores after garbage collection in decimal MB. Small negative values reflect measurement noise. Both variants used one test bundle containing both rendering paths. Procedural templates and the inventory require no additional model or texture download. The new inventory itself is approximately 68 KiB uncompressed.

| View | Before ms | After ms | Before FPS | After FPS | FPS drop | Total calls | Layer calls | Δ anon MB | Δ JS MB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| daxing day cockpit | 7286.6 | 7346.0 | 0.1372 | 0.1361 | 0.81% | 572 → 566 | 0 | 1.24 | -0.37 |
| daxing day overview | 2455.8 | 2494.6 | 0.4072 | 0.4009 | 1.56% | 476 → 480 | 9 | 5.65 | 0.89 |
| daxing night cockpit | 7015.3 | 7004.9 | 0.1425 | 0.1428 | -0.15% | 571 → 568 | 0 | -4.44 | -0.91 |
| daxing night overview | 2130.4 | 2166.3 | 0.4694 | 0.4616 | 1.66% | 405 → 416 | 13 | -6.61 | 0.15 |
| hongkong day cockpit | 1327.3 | 1344.5 | 0.7534 | 0.7438 | 1.28% | 70 → 82 | 11 | 8.02 | 0.46 |
| hongkong night cockpit | 1114.8 | 1139.0 | 0.8970 | 0.8779 | 2.13% | 70 → 85 | 14 | -8.87 | 0.55 |

<details><summary>Raw frame samples in ms</summary>

```text
daxing/base/day/8 cockpit 7236 7555 7302 7250 7238 7198 7275 7239
daxing/base/day/8 overview 2470 2417 2518 2417 2439 2465 2456 2464
daxing/base/night/8 cockpit 7193 7001 7041 6920 6938 6906 6949 7174
daxing/base/night/8 overview 2114 2172 2112 2113 2116 2109 2167 2140
daxing/new/day/8 cockpit 7241 7217 7465 7279 7558 7417 7253 7338
daxing/new/day/8 overview 2482 2484 2500 2535 2482 2541 2455 2478
daxing/new/night/8 cockpit 7010 6940 7247 7057 6967 6938 6938 6942
daxing/new/night/8 overview 2137 2178 2185 2162 2199 2188 2144 2137
hongkong/base/day/8 cockpit 1315 1282 1355 1314 1280 1335 1450 1287
hongkong/new/day/8 cockpit 1303 1380 1353 1346 1369 1354 1297 1354
hongkong/base/night/24 cockpit 1065 1096 1084 1071 1083 1093 1138 1085 1086 1348 1189 1049 1102 1086 1080 1097 1104 1086 1279 1176 1090 1066 1084 1118
hongkong/new/night/24 cockpit 1071 1094 1113 1146 1093 1111 1130 1076 1109 1338 1235 1076 1107 1133 1084 1158 1126 1152 1116 1361 1177 1104 1118 1109
```

</details>

### FOLLOW ME

The ordinary dispatcher offers one escort during manual taxi. Departures of
200 m or less skip the escort, including staging. Measure the full taxi path
from pushback handoff to the external hold for the chosen runway and aircraft.
Longer departures stage a van on the taxi line before stand release. The
dispatcher measures from the projected handoff, looking around 50 m within
40–60 m and preferring the forward view. If the early push sweeps across
the lane, staging can wait until the aircraft and tractor clear the site.
Only geometry can extend the search to the nearest safe metre up to 80 m.
The guide waits for movement and retains its normal withdrawal points.
An early bend outside the forward view gets a left or right cockpit cue.

The departure reservation holds new conflicting aircraft at their stand.
Already moving traffic keeps its clearance probe. Occupancy is checked
again before assigning the van and a blocked handoff waits for traffic.
Normal and skipped pushback use the same assignment and taxi checkpoint.

On arrival the first rollout dispatch stages one van on the aircraft-adjusted
exit route. The waiting position must be paved, outside protected strips,
clear of traffic and beyond the turning airframe. The normal vehicle mask
ramps up over two seconds during rollout. The body participates in dispatch
and contact checks while it waits. Runway vacation permits the existing
driver to lead. It never creates another van. An occupied waiting point
moves the search farther along the route. With no safe pickup, the pilot
continues on the assigned taxi line without an escort.

After a missed exit the driver travels along the original surveyed route to
a common approach to the stand. Remaining distances to the stand align the
two tracks. If there is no usable shared section, the driver withdraws at
the original bay. The guide never issues a clearance or writes flight
controls. Its route, pose, speed and crossing lease live in the traffic
checkpoint. Skipping taxi releases the guide immediately.

The driver measures progress near the active mission segment. The normal
spacing from the cockpit increases from 34 to 48 metres with ground speed.
For the 747 upper deck the same van starts pulling ahead as manual taxi
becomes available after pushback or runway vacation. Its straight-line
target is 76–86 metres ahead of the cockpit along the route. As the van
moves off the nose in a bend, the target returns toward normal spacing.
The cockpit view stays fixed relative to the pilot. The glare shield can
hide the van at pickup and a sharp turn can take it outside the windshield.
The guide slows for bends, waits for the aircraft and yields to existing jobs.
Speed and front bumper displacement are capped at 50 km/h (about 27 kt)
on each physics step, including permitted crossings and withdrawal. Slow down
to maintain separation even within the recommended 25–30 kt taxi range.
A full side-to-side crossing requires a reservation through the far side.
At the end of a leg the van pulls off the route and remains in its bay.

The [747 escort traces](qa/b747-escort.csv) cover YJ2101 from pushback
release at Daxing 107 through the Y7/G bend at night and YJ3129 from LAX
25R vacation via B4 to tug entry for 86B. Each flight and viewport pair
is one cockpit run sampled every 0.2 s. Vehicle X/Z are front bumper
coordinates. The eye-relative columns use the roof beacon. Route gap
uses centreline stations and is blank before the route is cached or
once withdrawal begins. The rendered flag identifies captured frames.
On YJ2101 the beacon moves beyond the right edge at 64.8–79.4 s in the
wide view and 63.8–80.2 s in 4:3. The turn and slowdown are visible
before this interval and the same vehicle returns as the nose aligns.

Physical contact with a moving, waiting or parked guide ends the attempt.
Each ground step sweeps the vehicle body, sign and lights in the aircraft
frame against separate convex airframe and wheel envelopes. Regenerate
`guide-hulls.json` with `node ops/guide-contact-geometry.mjs` after updating
the pinned aircraft meshes. Skips and changes of airport discard the escort.

Run `NODE_ENV=test node --test --test-concurrency=1 game/tests/follow-me.test.mjs`
for ordinary route clearance and daytime and night taxi checks. The arrival
cases start from rollout fixtures. The tests drive through the public taxi
controls and stop at the holding point or stand. They do not assess a landing.

For a rendered arrival review prepare the pinned Shanghai city pack
(`node ops/asset-store.mjs pull --group cities/pudong`). From the repo root
run `NODE_ENV=test node ops/check-arrival-escort.mjs prepare`. This uses
the control pilot with the departure taxi and cruise skips to capture
a real PKX–SHA touchdown, and bundles a standalone game scene. Serve
`qa/escort/site` on loopback port 18083 with a CDP browser on 19333.
Run `node ops/check-arrival-escort.mjs cockpit`, then `exterior` and
`missed` in separate runs. Each starts at that same touchdown. Mouse X
and Y control steering and taxi thrust. M cycles the autobrake and Space brakes. The normal world,
cameras, contact checks and 100 Hz integrator run in the browser. Each
folder under `qa/escort` pairs numbered images with `samples.jsonl`.
`sample` measures the initial eight frames. For an interrupted capture
with the same build and inputs, set `ESCORT_RESUME=1` to verify the saved
positions before appending more frames. The review scene uses a 512 px
shadow map to limit software rendering cost.


## Tractor assignments

The following metre values are simulation estimates for the authored models.
Manufacturer pages describe the equipment classes and aircraft compatibility.
The pin is signed from the aircraft nose axle towards the cab end, so negative
values put the axle inside the open fork.

| Equipment | Length × width × cab height | Wheelbase | Pin | Opening | Lift |
|---|---|---|---|---|---|
| [TMX-150](https://www.tld-group.com/products/conventional-aircraft-tractors/tmx-150/) | 4.60 × 2.35 × 1.68 | 2.76 | 2.70 | — | — |
| [TPX-200-MTX-E](https://www.tld-group.com/products/towbarless-aircraft-tractors/tpx-200-mtx-e/) | 7.15 × 3.15 × 1.78 | 2.92 | −1.15 | 1.66 | 0.18 |
| [TPX-500-S](https://www.tld-group.com/products/towbarless-aircraft-tractors/tpx-500-s/) | 8.55 × 4.10 × 1.96 | 3.64 | −1.40 | 2.04 | 0.24 |

A319, A320 and A321-211 (including U6 178) prefer TMX for
departure and TPX-200 for arrival. The alternative must clear the same
stand and path. The low belly of the 737-300 requires TMX for both operations. Both A330 definitions use TPX-200 with TPX-500 as backup.
A380 always uses TPX-500. The A330-203 remains a historical aircraft outside
the selectable airline roster. The background network dispatches A320 and
737-800 from its mobile stand and reserves a swept disc along the link.

The tractor ID includes its geometry revision. Gate and arrival jobs keep it
through checkpoint restore. Replay samples store the job clock, remaining
distance and nose suspension state. The two hinged bar pins follow the axle
and bumper independently. In a cradle, the split rollers close before lifting
the nose strut, then lower together before opening. The main gear remains
loaded. Decorative equipment in service bays uses the conventional chassis
without a deployed bar.
