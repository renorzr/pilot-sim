# Physics foundation

The browser game now uses a reduced-order, force-integrated aircraft model.
It remains an entertainment exercise, with synthetic coefficients and keyboard
fly-by-wire rate servos. It is not an A320 performance model or complete rigid-
body six-degree-of-freedom simulator. The ordered curriculum now drives deterministic engine-out and windshear
tasks through these modules. Random compound failures, engine restart
procedures and emergency electrical/hydraulic systems remain deferred.

## Update flow

```mermaid
flowchart LR
  Input[Keyboard / pointer] --> Controls[Stick and rudder servos]
  Weather[Wind field and density] --> Air[Air data and aerodynamics]
  State[Position and inertial velocity] --> Air
  Air --> Guidance[FD / AP / automatic thrust]
  Guidance --> Controls
  Guidance --> Engines[Independent left / right engines]
  Controls --> Dynamics[Forces and motion integration]
  Engines --> Dynamics
  Air --> Dynamics
  Dynamics --> State
  State --> Mission[Approach / landing / go-around rules]
  Mission --> View[Instruments / scenery / audio]
```

`flight.js` orchestrates the modules and retains task rules. All model modules
are independent of React, Three.js and browser APIs. The browser advances
`advanceSimulation` at 100 Hz using an accumulated remainder; rendering and
UI publication run separately. Mission triggers run before physical integration;
mission outcomes are checked after it. Their state is serialized in checkpoints. Each tick samples weather, updates controls,
computes guidance/engine output, changes attitude through rate servos,
integrates forces, refreshes air data and evaluates the mission.

| Module | Responsibility |
| --- | --- |
| `game/src/sim/constants.js` | Units, coordinates, active mass and compatibility aliases |
| `game/src/aircraft/registry.js` | Immutable versioned performance, geometry and system definitions |
| `weather.js` | Wind vector, density, deterministic gust/shear fields, runway friction |
| `aerodynamics.js` | Relative air velocity, IAS/TAS/groundspeed, angle of attack, sideslip, lift/drag, trim estimate |
| `engines.js` | Independent engine status, spool delay, N1, thrust, available capacity and asymmetric moment |
| `controls.js` | Spring-centred stick/rudder input and simplified pitch/roll rate servos |
| `guidance.js` | FD targets, wind correction, power-limited climb demand |
| `dynamics.js` | Lift/drag/gravity/thrust forces, ground friction, yaw/rudder coupling and integration |

## Conventions and state

All integration uses SI units. Position: x is runway-right, y is up, z is the
approach side. At yaw 0 the aircraft flies toward negative z (runway heading
270 degrees). Positive yaw/roll turns right; positive pitch raises the nose.
Wind direction is the compass bearing the wind comes **from**. Wind vectors
and gust amplitude are metres/second; the configured steady wind is knots.
`weight` is tonnes and contributes to mass, trim, lift loading and acceleration.

ALT in the primary display, exterior readout and FCU uses mean sea level (MSL),
including while parked or taxiing. `sim/altitude.js` converts the active airport's
local vertical datum using its recorded runway elevation and the active aircraft's
placement offset. RA uses `terrainRadioAltitude` and measures clearance above the
shared local surface. Normal guidance targets remain airport-relative internally;
their displayed MSL values add the active airport elevation. The historical return
scenarios already author their selected altitude targets in MSL feet.

- `velocity`: inertial world velocity in x/y/z. This is the translational
  state integrated by the model; attitude and targets never assign it in flight.
- `airData`: wind, density, relative velocity, true airspeed, IAS approximation,
  flight-path angle, air/ground track, groundspeed, angle of attack, sideslip,
  dynamic pressure, lift/drag coefficients and forces, load factor and energy.
- `speed`: derived IAS approximation in m/s, retained for controls/instruments.
  It uses TAS multiplied by the square root of density ratio (equivalent-speed
  approximation); compressibility, pitot errors and temperature are omitted.
- `verticalSpeed`: derived world vertical velocity. Wind affects relative
  airflow; an updraft does not instantaneously teleport vertical velocity.
- `engines[]`: definition-ordered status (`running`, `off`, `failed`), health,
  optional individual lever override, command, spool, illustrative N1 and
  signed thrust in newtons. `thrust` is a derived aggregate for compatibility.
  The shipped A320 has left/right engines at indices 0/1. Engine layout, capacity,
  moment arms and audio positions belong to the active definition.
- `controls`: rudder demand/trim/applied position, default assistance and
  pitch/roll rate commands. Q/E command rudder; assistance yields to manual
  pedal input. The help panel allows assistance to be disabled.
- `forces`: last integrated world-force components, lift, drag, thrust and weight.
- `clock.accumulator`: fractional tick remainder, included in phase snapshots.

Phase retry deep-copies this state and clears held stick/pedal demands.
Weather fields use analytic functions of position, simulation time and seed,
so retry uses the same weather without random render-frame dependence.

Full ILS training uses light gusts. The wet-runway crosswind lesson uses a
stronger fixed-seed cell. Both airline arrival paths install the same
destination-runway profile after entering the destination frame. The new wind
contribution starts at zero and blends in after the aircraft enters the approach
corridor. Smooth horizontal, altitude and time weights fade the cell near the
ground, outside its boundary and at the end of the pulse. The sum of the
gust and local wind changes is limited horizontally and vertically. The seed,
phase, field geometry and any deviation timers are saved in the flight state.
Manual flight and AP1 both sample this wind through the same relative-airflow
model.

The final-approach monitor tracks lateral, glide-path and IAS tolerances
independently. Each deviation must persist for two seconds to appear in the
status hint and must stay within tolerance for two seconds to clear. An active
deviation counts at the 1000 and 500 ft gates alongside the current path,
configuration and descent checks. The landing checklist still applies. TOGA
ends the monitoring cycle. The windshear lesson retains its own warning logic.
CX780 uses the shared monitor during its historical manual final, with the
emergency configuration and speed envelope. Its stop and thermal assessment
uses the aircraft's actual contact and braking history.

Against a running QA build, use `node ops/check-approach.mjs <url> wind-normal`
to check AP1 and both stable gates, or `node ops/check-approach.mjs <url> wind-strong`
to check the IAS warning and native TOGA input. The checks log simulated
wind vectors, LOC/G/S deviation, IAS and cockpit status.

## Physical model and boundaries

The core uses `L = q S CL`, `D = q S CD`, `q = rho V² / 2` and `a = F / m`.
Lift is perpendicular to relative airflow and rotates with bank; drag opposes
relative velocity. Gravity acts downward and thrust follows body heading and
pitch. Forces, rather than an assigned descent rate, change velocity and
position. The polar includes configuration, induced drag, sideslip and an
extra drag term for non-running engines, with a smooth post-stall lift falloff.

Pitch/roll retain the approved keyboard-friendly rate response, neutral bank
hold and simplified bank protection. Yaw has an integrated rate, aerodynamic
restoring/damping terms, bank coordination, an asymmetric engine moment and
rudder moment. This is a coupled reduced-order model; full inertias, flexible
surfaces, flight-control laws, exact rudder authority and high-angle departure
physics are not represented.

Automatic thrust distributes demand over available engines within lever
limits. Failed/off engines produce no thrust and cannot be re-powered by
speed demand. FD/AP command attitude through the same controls; their climb
target is bounded by available power. The speed target is not a guarantee:
insufficient power or excessive pitch can still cause speed loss/stall.

Ground contact supplies a normal reaction. Gear/spoilers affect the model,
wheel braking is bounded by available friction, and reverse comes from the
running engines. Stopping is judged by **groundspeed**, so a stationary
plane in wind can legitimately show nonzero airspeed. Runway contact remains a flat surface. Shared triangle-heightfield collision
now detects terrain/water contact with swept body/wing/nose probes and freezes
the failed flight at impact. Runway suspension uses the shared reduced-order solver below. Detailed tyre
slip curves and structural flexibility remain outside scope; building/vegetation
and independent survivable water contact use their own established handlers.
The 64 t VAPP/configuration limits remain fixed task presets; changing mass
in a model test does not perform a certified landing-speed calculation.

Normal-task weather is the existing 5 kt headwind. The windshear lesson
adds a smooth, localized elliptical wind disturbance with altitude fade; its
strength is sampled by both the physics and task controller. Gust/shear/
friction remain extensible; there is no general weather editor. The photographic cockpit frame and mounted instruments share a small visual
head-motion transform; the flight state remains separate from that transform.

## Historical off-field contact

A historical mission can select `kind: 'off-field'` and provide an
`offField` layout with `levelId`, `airportId`, a versioned `id` and a `strip`.
The live mission and any recorded airport layout must match this identity.
The flight loop checks the near-ground envelope and swept region before
passing the layout to dynamics. Runway pavement and US1549 keep their own
handlers. No ordinary airport opts in.

`history/off-field-surface.js` accepts a local metre profile through
`landingStrip`. Increasing X stations carry Y heights at Z zero. The optional
grade is dY/dZ. Each face exposes its four corners for a matching mesh.
For irregular surveyed boundaries a scene may instead supply a strip with
`id`, `material` (farmland or grass), `ceiling` (maximum local Y) and three
synchronous queries in the same frame.

- `sample(x,z)` returns height and upward unit normal, or null outside.
- `interval(a,b)` returns the first connected in-region segment as
  `{enter,exit}` fractions from zero to one, or null.
- `sweep(a,b)` returns the earliest probe hit as `{fraction,gap,normal}`
  or null. Gap is signed distance from a to the hit plane along its unit normal.

The accepted city index remains active. Layouts may add obstacle boxes in
the city format or return `{fraction,obstacleId}` or null from
`sweepObstacles(previous,current)`. A layout's `hazards` are labelled
rectangles or custom intervals. After contact, crossing a ditch, water
boundary or strip edge with the aircraft reference point ends the slide.
Water here is an excursion hazard, independent of Hudson flotation.

`history/off-field-landing.js` uses the runway strut model and aircraft
body probes at up to 1/240 s per substep. Rolling, brake, lateral grip,
sliding friction and wear coefficients are gameplay estimates. An optional
strip `coefficients` object supplies all five as `rolling, brake, grip,
slide, wear`. Normal impact energy above the tolerance contributes damage
once per peak. Sliding adds distance and load dependent wear. Success
requires 1.5 s of support below 0.25 m/s and 0.03 rad/s without critical
damage. The optional `offField` recording channel preserves contact and
outcome across seeks and attempts.

### Scrape heat and evacuation

The Michoud and Zhukovsky layouts opt in with a `scrape` table keyed by
surface material. Moisture runs from 0 (dry) to 1 (saturated), with a
point sample taking precedence over the layout. The thermal model also
accepts pavement for a future contact adapter. Each aircraft's `scrapeHeat`
binds its audited body probe IDs to left nacelle, belly and right nacelle.

For each zone, sum normal impulse (N s) times local tangential speed
(m/s) times the material's sliding coefficient and wet heat retention.
Limit the supported load to one aircraft weight per zone to separate the
brief impact from sustained sliding. Divide the retained work by the
configured capacity to get a dimensionless temperature rise. Exponential
cooling continues in flight and during evacuation. Peak impact and cumulative
abrasion determine a leak index. Hot leaking zones ignite, then neighbouring
zones integrate exposure to flame. A combined intensity of 1.55 blocks
evacuation. All coefficients are illustrative gameplay estimates.

A loaded belly or nacelle stop on the levee adds a 12 s evacuation window.
Ural uses its existing 233-person evacuation clock. An uncontrolled fire
before evacuation ends overrides the stop. The score retains a penalty for
peak fire even when flames die out. Thermal state, event times, contact
anchors and wind travel with the optional off-field snapshot. Presentation
reconstructs the plume at recorded time without storing particle history.

The synthetic layouts in `game/tests/helpers/off-field-layouts.mjs` exercise
the Ural 178 identity (`history-ural178`, `uubw/2019-v1`) and a test-only
TACA 110 levee. Neither supplies production scenery or surveyed boundaries.

## Runway contact

`sim/runway-contact.js` integrates near-ground motion in substeps no longer than
1/240 s. `body-transform.js` uses the renderer's YXZ convention. Definition-owned
wheel groups distinguish axle centres, tyre radii, pivots, retraction angles and
strut travel and the shared actual nose-steering transform from the legacy bottom-marker `contacts.main/nose` arrays. A380 has
four main struts and 20 main tyres; A330 keeps both axles on each main carrier.
Inertias, travel, spring/damper calibration and damage thresholds are game estimates.
`ops/audit-runway-geometry.mjs` checks the pinned GLB's actual support vertices;
it does not rebuild or replace historical assets.

Each strut has a shared implicit spring/damper compliance. Iterated unilateral
normal impulses jointly constrain tyres and body probes and produce pitch/roll moments about the model
reference; the reference is treated as the reduced model's centre of mass. Impulses
cannot pull the aircraft onto the ground. Brake/side friction is capped by measured
wheel load. Near-ground elevator torque is finite and the contact moments oppose
the command; airborne rate servos retain their established response. Strut compression
is read by the visual rig, including retracted geometry, without state writes.
A330's multi-axle carriers use separate runtime spin pivots so wheel rotation cannot
move an entire bogie. Original meshes, UVs, paint and pinned GLBs remain intact.

`terrain/runway-surface.js` queries every source runway in the accepted airport
frame, including reverse directions, scenery strips and Changi 20C. Real airport
pavement is at local Y=0.06 m and training pavement at Y=0.035 m, shared with the
renderer. Paint is a visual overlay. `runway.ground` remains a legacy aircraft
reference-height convention for guidance, never the pavement's physical height.
US1549 uses its explicit MSL runway elevations (the top of its rendered solid slabs);
its water forces/entry detection and AF447 ocean contact remain independent.

`airborne` and `noseWheelDown` derive from actual contact, load and clearance with
short separation hysteresis (all tyres clear by 2 cm for 80 ms). This prevents
millimetre unload/recontact during rotation from publishing an unstable departure.
A landing cycle is armed after all tyres clear by 0.3 m, or at an airborne
scenario start. Initial rotation recontacts retain their measured impact data
without becoming landings. Landing rebounds retain their landing state until a
positive-force departure; the recorder emits one departure per landing cycle. Liftoff does not reset origin height or vertical
velocity, nor does landing pin the reference to a constant height. Actual first
wheel contact retains incoming normal speed before support impulses for touchdown
assessment. Rebound is distinguished from a force-supported touch-and-go departure
when archiving the previous touchdown. Static settling is confined to initial
placement and labelled ground-stage jumps. Ordinary integration logs bounded split
position corrections (at most 2 mm per substep), support impulses, loads, compression,
per-tyre gaps and body gaps in `runwayContact`.

Body support vertices include the aft fuselage, belly, nacelles and wing extremities, selected for the visible structural variant. Hidden wingtip meshes cannot create contact.
Their sweeps include angular displacement, subdivide by maximum point travel and
refine first contact. Actual normal impact speed, impulse and sliding distance
produce one feedback event per continuous contact, load-scaled abrasion damage
and severe-impact failure. Body rubbing drag is capped by its measured normal impulse. Broad-phase culling uses the rotated hull and tyres rather than reference height or the airborne flag. No common pitch-angle tailstrike gate is used. The same
path runs during rotation, landing, rollout and recontact; ordinary terrain and
obstacle detection retain their separate classifications.

Checkpoints retain contact state. Recording adds a versioned optional contact
Float32 channel for compression, support and damage, with sparse contact events; packed legacy frame strides
are unchanged and replay sampling never reruns the solver. The archived aircraft
foundation baseline is preserved; changed ground intervals have dedicated contact
evidence, while remote air and independent water numerics remain regression checks.

`game/tests/runway-contact.test.mjs` writes ignored `qa/runway-contact/physics.json`.
It checks continuous four-model liftoff, static support, pure-rotation sweeps,
severe impact, every airport runway direction, GLB/tyre agreement within 1 cm,
checkpoint and replay behavior. `ops/check-runway-contact.mjs` bundles a dedicated
pre-flight QA scene with production dynamics/input/GLB/cameras, serves it only on
loopback for automated real keyboard/pointer validation, and closes that server
when done. It records rendering, local resource requests, tyre/body gaps and
liftoff continuity under `qa/runway-contact/browser/`. It does not publish an
acceptance site or unlock A330 for ordinary airline missions.

## Extension APIs

`createFlight(mode, {scenario, landingConfig, weight, weather})` supplies initial
conditions. `setWeather(state, patch)` changes the air mass while preserving
inertial velocity. `setEngineStatus(state, index, status)` changes independent
engine availability; it does not implement an operational restart procedure.
`setMotion(state, {speed, verticalSpeed, yaw})` is an explicit initial-placement
helper for scenarios/tests, not a live flight controller.

For example, a headless model test can create a crosswind field or turn off
one engine. These functions are module APIs, not hidden keyboard cheats. The
`missions/catalog.js` curriculum and `missions/runtime.js` controller now use
them for initial presets, one-shot triggers, alerts, configuration hold,
escape detection, continuous stability, task-specific outcomes and scoring.
`missions/progress.js` validates optional local browser records separately
from physical/checkpoint state. Phase retries restore events and environment,
but are marked as practice so they do not write whole-level scores.

## Verification

`npm --prefix game run test:flight` runs the normal exercises and physics
invariants. Coverage includes complete full/short/CONF 3 approaches, go-around,
takeoff, control signs/return, independent engines, mirrored failure yaw,
rudder assistance, wind-vector identities, inertial continuity, mass effects,
post-stall lift, power-off energy loss, wet-friction stopping and reproducible
checkpoint/timestep behavior. Browser checks verify actual keys and live UI.

Equation references (these support the model form, not its synthetic coefficients):

- [NASA Glenn: lift equation](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/lift-equation/)
- [NASA Glenn: drag equation](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/drag-equation/)
- [NASA Glenn: relative velocity](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/relative-velocity/)


## Expanded missions, system capabilities and circuit

The rejected takeoff presets apply only to the fictional training strip and
default A320 load, wind and friction. The operations seed picks a paired
warning speed and brake effectiveness. The ground solver still integrates
engine spool, rolling resistance and wheel braking. Each tyre must stay on
the pavement. Within five seconds of the warning the player must brake or
reduce thrust by at least eight percentage points. Completion requires actual
braking and one second stopped at idle with brakes held. Delay, peak lateral
offset and remaining runway determine the score.

`sim/systems.js` separates availability from the crew-selected modes. A/THR
failure holds the last engine commands until a lever match or deliberate
detent override. The exercise requires a lever match, acknowledgement and ten
continuous seconds within 10 kt of VAPP. Failed availability survives normal ON selections. ILS loss
invalidates LOC/G/S and disconnects approach guidance; surviving HDG/ALT never
uses hidden runway geometry. Flap jam freezes actual actuator position.
The game CONF 2 task resets VAPP to 165 kt; no performance calculator exists.

`missions/route.js` projects the current continuous position onto five fixed
legs and uses a lookahead point. Leg completion requires proximity/progress;
the initial turn also requires 1100 ft. Guidance commands attitude via the
existing servos. No waypoint transition assigns position or velocity. The
route ends by following the runway extension rather than chasing the threshold
after crossing it. Single-engine return keeps the failed engine and the same five-leg
sequencing, with the first turn at station 6000 m, a 5700 m downwind offset and
a 1100 ft base leg 7900 m from the threshold. Real approach gates begin only on the final leg.

Dual-engine glide starts clean at 3870 ft / 15.7 km, 650 m left of the
runway and 10 degrees off runway heading. Both engines fail
after two seconds; automatic speed control, AP, reverse and powered go-around
remain unavailable. Simplified battery/control authority and a game glide FD
are retained. Sink demand derives from drag and energy, with a speed-error
pitch correction; lateral glide FD uses the runway/map bearing and wind
correction without ILS capture. Actual forces still determine motion. Flare begins near
80 ft for this synthetic high-drag scenario. The ND range estimate uses the
synthetic polar, current configuration, height and wind, not a certified glide
performance database. Detailed relight, RAT, electrical/hydraulic degradation
and flight-control law changes remain outside scope.

Weather presets now drive rain, fog/visibility and overcast in rendering as
well as vector wind/gusts and wet-runway friction in physics. The minimum is a fictional game threshold. Safe recovery is an intermediate
stage: the level stays active until the subsequent visual landing and stop.
Late decisions can recover and land, with a score deduction. Jammed-flap go-arounds allow the actual stuck setting
so task cleanup cannot demand an impossible actuator position.

Radio state is independent of aircraft control and never alters flight forces.
Its event queue uses simulation time, deduplication and checkpoint history;
media playback observes that queue, shared pause/mute and time scale. Recorded
height/safety clips duck dialogue. Self-hosted assets avoid runtime dependence
on remote synthesis or available operating-system voices.


## Terrain awareness and clearance monitoring

`terrain/heightfield.js` owns the render-grid dimensions and vertex heights.
`world.js` draws those exact vertices. Physics samples the same triangle
interpolation (not a separate smooth formula), including the coast. Swept
probes use <=8 m spacing plus a binary impact refinement, covering the fuselage,
nose and banked wing tips. Impact runs before route progress or landing success;
no later tick can move a result state. Tests compare the height query with
raycasts against an actual Three.js mesh.

The PFD RA now samples real ground/sea below the aircraft. The main altitude
tape and 1500 ft task/ATC clearances remain airport-reference game heights.
The 1500 ft circuit is explicitly sea-side with a left turn; normal and
single-engine complete flights keep over 1000 ft of terrain clearance once
above 1100 ft on the circuit, rather than assuming 1500 ft is safe everywhere.

The game terrain predictor checks 30 seconds of current ground track, turn
rate and vertical motion, using a narrow forward fan. Caution precedes urgent
PULL UP (15-second contact / near-clearance envelope), with repeat cooldown
and clear hysteresis. Normal low, aligned, configured runway arrivals are
inhibited; elevated terrain is always checked, regardless of gear or APPR.
Configured runway arrivals project buildings along the measured track with the
full aircraft clearance envelope, rather than hypothetical side rays into
buildings beside a clear final. During the first two seconds of a powered,
aligned runway departure, distant building predictions are confirmed while
vertical speed develops. Obstacles within eight seconds, sinking/off-axis/slow
departures and elevated terrain remain immediate; contacts are never inhibited.
It is a game safety aid, not certified GPWS/EGPWS or a navigation database.

ATC stores a live clearance, phase grace, sustained-deviation timers,
notifications and recovery state. It monitors actual altitude, heading and
route geometry; choosing an FCU value or playing a readback never substitutes
for compliance. Reminders can repeat after 25 s and expire instead of playing
against a superseded clearance. Engine/emergency conversations keep priority.
The base leg explicitly clears 1250 ft, replacing the earlier 1500 ft circuit
height. A final-turn grace prevents normal base-to-final intercept warnings.

Urgent terrain warnings temporarily supersede ordinary altitude compliance.
An advisory remains visible/audible without replacing the glideslope or commanding
an AP escape climb. For urgent warnings, powered
FD/AP requests a terrain-safe altitude through the existing attitude servos
and power limit; the selected FCU value and manual inputs are untouched. A
temporary terrain floor is released only after safe terrain and route recovery.
No geometry or engine power is changed to make an escape succeed.

Radio DSP processes only the pilot/tower media source, with band-pass,
compression, gentle saturation, gated carrier noise and PTT clicks. Height
and safety cues retain a separate clean path; urgent GPWS/windshear cues
cannot be displaced by lower-priority height calls. Pause/mute/reset zero
the carrier. Browser QA checks decoded voice, output signal RMS, carrier gain,
PTT events and quiet pause/mute in addition to subtitles.


Active radio clips follow the media clock without repeated current-time seeks.
This preserves pause continuation on simple static hosts without HTTP Range
support. Event expiry removes stale lines; rate/pause controls handle ordinary
clock alignment. Carrier gating discards stale gain automation on pause/reopen.


## Correcting final-approach nuisance alerts

The original landing inhibit required |x| <90 m. A normally descending final
with 120–180 m of lateral error being corrected toward centerline therefore
predicted contact with the flat airport as a terrain conflict, including a
PULL UP at about 222 ft / 1 km. It could also introduce an unnecessary ATC
terrain floor and command a climb out of an otherwise recoverable approach.

The inhibit now tests a bounded arrival envelope narrowing toward the runway,
closing ground track, actual gear, plausible descent/bank and longitudinal
contact near/within the runway. Brief lateral corrections are not extrapolated
unchanged to touchdown; lateral landing accuracy remains the approach monitor's
responsibility. Expected low airport contact is excluded only in that envelope.
Raised terrain (>5 m) remains in the forward samples even for a valid arrival.
Undershoot, excessive descent, gear-up and missed approach still warn. Tests
include both sign lateral errors, a real-control full circuit with >90 m
correction, bank rollout, a synthetic ridge in the arrival path and unchanged
real hillside collision/alerts. This remains an illustrative game envelope.


## Unprepared arrival entries and cabin motion

`missions/arrival.js` sets up approach entry. Basic landing and go-around start
on the 3° path with captured beams and a checked landing configuration.
Advanced intercepts begin offset from the runway with an intercept heading, clean physical
actuators and no preset ILS capture, gate success or checklist confirmation.
Full ILS starts 22 km out / 3000 ft; shorter powered intercepts are 10.5–15 km /
1500–1700 ft. Initial placement is followed by the normal air-data/trim/spool
initialization, rather than a controller moving the aircraft onto final.
Takeoff/circuit levels retain their continuous runway starts. Rain and fog starts on the configured 2.1 km final with no credited gates.
The FCU exercise starts trimmed at 3000 ft. Its selected V/S bounds guidance
until altitude capture. Completion requires observed heading, altitude,
airspeed and descent response followed by 15 seconds of stable manual flight.
Bare `createFlight('landing')` configured presets remain internal model fixtures.
UI levels supply `levelId` to select the appropriate starting profile.

Touchdown records actual gear/flap positions and checklist state. Normal
landing and fault completion validate this record, so late switch changes
do not satisfy preparation. The emergency dual-glide lesson checks its
actual gear/CONF 1 instead of requiring the normal powered landing checklist.
Go-around instructions wait for approximately 800 ft; the jam trigger waits
for physical CONF 2 before freezing the actuator on attempted extension.

`sim/cabin-motion.js` samples deterministic, purely visual head motion from
simulation time, speed, wind, touchdown descent and nose-wheel contact.
A damped main-gear impact, smaller nose-wheel impact, ground rumble and
weather buffeting drive the same cockpit rig and Three.js camera. The
stable UI overlays remain outside the rig. Pausing freezes the pose; retry
reproduces it from saved time/contact/weather state. No visual transform
changes aircraft attitude, velocity, contact or sensor readings.

Weather also supplies small seeded pockets roughly once per 55-second
cycle, with a 2.5–3.7 second envelope and calm gaps. The wind field applies
the physical air-mass component (up to 0.2 m/s at normal strength); visual
level-flight response is limited to above 1000 ft, low bank and low vertical
speed. Existing stronger gust/shear fields remain actual aerodynamic inputs.
Standard / 0.35 reduced / off applies only to visual head motion, is saved
locally and initially honors prefers-reduced-motion. Changing the setting
does not remove weather forces or recreate the aircraft/audio simulation.


## Shared flight-envelope warnings and damage

`sim/flight-envelope.js` runs once after every actual physics step, including
ordinary lessons, airline flights, US1549, QF32 and Sichuan 8633. Stall warning
updates also share that dispatch; historical mission state machines retain
only their specific incident and assessment logic. The PFD red speed limit and
overspeed detection use the same aircraft definition and actual flap/gear
positions. A simple ISA sound-speed estimate adds the high-altitude Mach limit.
These are authored game presets, not certified aircraft limits or protections.
The shared `speedLimitedDescent` guidance helper shallows a descent near its
actual speed limit using drag/thrust and energy balance. It changes FD/AP
requests only; players can still exceed the envelope. This also keeps an
emergency-descent FD from recommending a sustained overspeed at idle thrust.

Overspeed, excessive bank/pitch and load factor produce debounced visual and
repeating electronic warnings. Overspeed uses a faster pulse pattern. Sink-rate
warnings use actual terrain clearance below 2500 ft, with a threshold of
`1000 + 0.7 * AGL_ft` ft/min; a high-altitude emergency descent alone is not an
airframe damage condition. Brief excursions have debounce and exposure grace;
warning clearance needs 0.8 seconds. C acknowledges a current cue without
repairing anything; an unresolved envelope violation re-arms after six seconds.
Persistent damage remains visible even after acknowledgement. Actual damage first reports at 2% with its performance effects; later structural escalation or actuator jamming re-arms the cue once, without a per-frame notification loop.

Overspeed warns after 0.3 seconds above the indicated limit. The damage
calculation uses unrounded IAS. Up to 3% excess only warns. For excess in
(3%, 5%], (5%, 10%], (10%, 20%], (20%, 30%] and above 30%, damage starts
after 30, 15, 8, 4 and 1.5 seconds respectively. Each part tracks time above
each threshold separately, capped at its grace period. Time below a threshold
removes two seconds of exposure per second. Only the portion of a step past
the current band's grace period contributes damage. Positive and negative
overload have independent two-second clocks.

During travel the conservative cockpit limits and selection interlocks stay
in effect. Flap damage limits interpolate by actual travel between adjacent
detents, including the separate slat and trailing-edge contributions at
CONF 1 and 1+F. Gear extension scales the fractional excess above the gear
limit from zero when stowed to the full excess when down.

Sustained airframe overspeed or excessive positive/negative load accumulates
structural damage, reducing lift and control authority and increasing parasite drag. Trim guidance
and the selectable-speed floor use the reduced lift capability as well.
Severe cumulative structural damage ends the flight without inventing ground
contact. Flap and gear overspeed accumulate independent damage, eventually
jamming their actual positions; gear damage also reduces braking. The shared
`sim/configuration.js` actuator path combines these jams with scripted failures
and QF32's slower/alternate actuation. It never repairs a scripted failure or
changes selected switches to manufacture actual capability. Wind forces remain
independent of reduced control authority. Pitch/bank or sink warnings alone do
not accumulate structural damage.

Damage does not heal after deceleration, acknowledgement, a destination skip or
a continuous airport-frame handoff. Checkpoints retain the damage they contain;
retries restore that checkpoint rather than a fresh aircraft. No new airborne
exposure accrues during ground/water operation, presentation freezes or Sichuan
incapacitation. Recording retains sparse warning changes and a five-value optional
numeric channel (damage and jam positions, about 400 bytes/second at 20 Hz),
so replay restores original warnings and sounds without recomputing damage.

## Stall alerts and continuous missed approaches

`sim/stall-warning.js` observes the same configuration-dependent lift peak as
`aerodynamics.js`. It never changes lift, pitch or velocity. Warning thresholds
are 85%/95% critical AoA, with an active-warning clear threshold of 78% held
for 0.6 seconds. The red event repeats at three-second simulation intervals;
state and timers are checkpointed. Ground/landed/result states inhibit it.
The PFD and HUD stay visible alongside terrain warnings, and the clean stall
clip takes priority over ordinary height cues. Recovery removes a queued or
paused stale stall clip. Radio is ducked during safety speech.

`missions/recovery.js` handles all landing-required levels after TOGA. It
normally observes actual 3000 ft / 150–220 kt / gear / flap cleanup and three seconds
of stability, allowing the actual jammed setting. It then issues a coastal
return route from the current location; it never assigns position, velocity,
engine status or repairs system capabilities. The route uses sea-side points,
3000/2500/2200 ft descent stages and a base/final intercept. Full ILS uses a
longer 14 km base at 1500 ft for a genuine capture from below; normal returned
arrivals use 10 km / 1750 ft map guidance. Wrapped heading is required for LOC
capture after a whole circuit. An ILS-loss final disconnects AP/FD and remains
visual. New approach gates, height calls and checklist do not inherit success
from the aborted final. Physical touchdown configuration remains required.

The rain and fog exercise uses 1200 ft and a pair of left turns for a
short return from the runway track. A decision below 100 ft costs 10 points.
Night, rain and fog, and ILS loss require visual reference at 200 ft and
through touchdown. Fog visibility and cloud base improve over 60 seconds after safe recovery.

The windshear exercise ends in flight. After TOGA and escape or early avoidance,
the aircraft must climb above 2000 ft at 150–220 kt with gear up and flaps at
1 or less. Five continuous seconds with vertical speed above 0.5 m/s, pitch
between 0 and 20 degrees, bank below 12 degrees and no stall or terrain alert
complete the exercise. The FD continues to guide toward 3000 ft. Revision 3
separates this score from previous return-to-land attempts.

Recovery legs keep their own live ATC altitudes; they do not reuse the original
1500/1250 ft circuit voice clearances. The initial return instruction and final
landing exchange remain automatic. This prevents radio/HUD altitude conflicts.


## Ground-contact go-around

TOGA can now enter the go-around procedure after a valid touchdown during
rollout. `landed` remains the wheel-contact state while `goAround` permits
manual pitch control and a new lift-off. Selecting TOGA retracts spoilers,
cancels reverse and releases automatic braking, without repairing failed
systems or assigning velocity, position or engine spool. Manual brakes remain
active while held. The normal force-based lift-off condition in dynamics
releases the wheels; only then does `landed` clear. Ground gear retraction
remains blocked. The previous contact is archived in `landingAttempts`, while
the current touchdown and nose contact are cleared on lift-off so only the
subsequent real landing can finish the mission. Retry preserves these states.
Touch-and-go is a game simplification and does not model detailed reverser
actuation, brake temperature or aircraft operational rejected-landing limits.

During a touch-and-go recovery, passing 1100 ft changes only the requested
ground track to a sea-side left turn while the real climb continues to 3000
ft. ATC amends the heading with turn grace. This protects the longer
single-engine climb without adding thrust or relocating the aircraft.


## Radio emergency severity

`comms/emergency.js` observes actual fixed-tick state and updates only radio
state. Fixed first declarations cover low takeoff engine loss, double failure
and flap jam; controllable manual-thrust or signal-loss procedures remain
ordinary fault reports. Transient escalation uses sustained low-height stall /
vertical energy loss or imminent terrain prediction, with hysteresis/timers.
A single failed engine can downgrade only after 20 s stable above 1200 ft;
transient distress cancellation needs 15 s safe recovery. These are synthetic
game thresholds, not aircraft operating limits or mandatory real-world fault
classifications. Snapshot/retry includes monitor and declaration state.

Queued declarations carry severity and 4/3 priority above 2 fault reports,
1 ATC reminders and 0 routine traffic. Pending high-priority declarations keep
their initial safety-call grace; lower traffic cannot reset that delay or
interrupt their acknowledgement. A higher-severity event may supersede lower
traffic. Resolved transient distress restores any underlying urgency. Radio
classification never supplies thrust, repairs systems, moves the aircraft or
substitutes for actual flight/ATC compliance. The MP3 builder uses the identical pilot voice/pitch for both the signal
and Mandarin body, joining exactly three spoken signal units; waveform QA
checks the actual encoded repetitions as well as the caption strings.

Signal cadence trims only boundary silence, retains internal word pauses,
and uses 1.10 atempo with 80 ms repeat gaps. This removes the old per-unit
1.2 s silent tail while preserving speaker/pitch and all three call groups.
Waveform QA measures the actual prefix completion time (<2.5 s).

## Real airport scene: Daxing

Basic taxi uses the Daxing 17L handoff and stops before the hold. The night
arrival uses Changi. Other training exercises use the fictional coastal world.
Training records remain specific to each mission.
The second-stage airport exercises carry `airportId: daxing` in live state and
checkpoints. Runway 17L's local frame is derived from OurAirports threshold
endpoints, preserving x right / z approach / y up. Its approximately 3.8 km
landing distance, painted identity, compass, wind, FD, selected heading and ATC
share the same airport reference. Other civilian runways are scenic only.

The game compass shows **true heading**. The displayed ALT and FCU targets use
**MSL altitude** throughout the flight; RA shows local terrain clearance.
Threshold elevation expresses source DEM heights and internal guidance targets
in the airport's local frame. Pressure-setting errors are not simulated. A documented airport
platform is graded to zero with a smooth transition into the DEM. The same
250 m rendering grid and triangle interpolation serve terrain queries, swept
contact and predictive alerts. Source samples are roughly 700 m apart; this
is not a surveyed obstacle database. Decorative buildings do not yet supply
individual collision volumes.

Inside the existing bounded, configured runway-arrival envelope, every raised
terrain sample remains checked, while warning margins reduce with predicted
height. The former fixed 150 m caution margin falsely identified small DEM
undulations as hazards during normal descent. Imminent impact still warns;
gear-up, undershoot, divergent flight and genuine elevated ridges retain their
warnings. Tests include the real complete approach and synthetic ridge hazards.

Daxing uses a synthetic 3-degree ILS-like profile and local left-side missed-
approach return. It does not include a current SID/STAR, published ILS service,
certified minima or complete Beijing restricted-airspace database. This is an
airport takeoff/landing practice. City-to-city flights now connect all six airports.


### Stand departure and ground control

Daxing takeoff revision 2 starts stopped at real stand 107. An independent
cinematic camera shows the airport while automatic crew dialogue prepares
push/start and CONF 1. Tug geometry, pushback mechanics and detailed startup
are abstracted. A labelled transition moves the stopped reference to the real
lead-in's apron start. It does not claim to integrate a tug manoeuvre.

The normal taxi remains force-integrated with engine spool, rolling resistance,
wheel grip and manual brakes. Before takeoff clearance the lever and actual
engine command are capped at 18%; pitch rotation is inhibited. Left/right stick
plus rudder controls a simplified nosewheel bicycle yaw target, bounded to
0.35 rad/s; the original high-speed runway steering remains after clearance.
Groundspeed rather than IAS controls taxi limits. Aim for 25–30 kt when clear, slowing for turns and traffic. Speeds above 30 kt receive
automatic radio reminders. Four seconds above 33 kt deducts 5 points, with a
20-second cooldown and a 25-point cap across departure and arrival. Speed alone
does not end the task. The flight-wide ledger survives airport transitions and
checkpoints; final scoring applies it once and shows the deduction. Arrival
retains its 8-second braking grace and 3-second reminder delay. Route deviation
over 34 m and unauthorized protected-runway entry still end the task. These are
game limits.

An explicit optional skip advances elapsed taxi time at a nominal 12 kt and
places the aircraft stopped outside 17L, with zero lever/velocity and neutral
controls. Engine failures, weather and other systems remain unchanged. It does
not grant entry clearance or lineup completion. Actual manual travel, centerline
position, heading, low speed and a stationary alignment interval are required
before requesting takeoff clearance. The tower's entry transmission and later
takeoff transmission separately unlock entry and full thrust. Snapshot retries
preserve these permissions and are still marked practice. The normal takeoff
completion also requires this ground sequence to have been completed.

Daxing pavement/paint layers share `ground-layers.js`; the runway bearing plane
is also used by physical runway contact.
The highest pavement remains below paint at taxiway/runway intersections.
Only paint uses a decal slope bias; pavement slope bias previously reversed
visibility as the camera moved. Paint retains scenery depth tests, skips depth
writes and renders after opaque geometry; material batches preserve that order.
Paint stays a visual overlay. The runway slab height is part of the shared
physical surface; base terrain retains its original elevation.


## City-to-city phase transitions

The airport registry constructs independent threshold-based local frames for
Daxing 17L and Xiaoshan 07. Renderer geometry, contact/GPWS terrain triangles,
wind reference, true heading, synthetic approach and taxi guidance select the
same airport by state identity. Their DEM grids are cached independently.

Normal route flights retain actual stand departure, manual ground permission,
lineup and takeoff. Six chart-derived initial departures replace the former
universal 4.5 km point and 1200 ft turn gate. Published coordinates, magnetic
headings, altitude terminators, crossing restrictions and explicitly simulated
radar/handoff segments are documented in [Initial departures](docs/DEPARTURES.md).
These are pinned initial segments, not a complete operational SID database.

The same segment drives ND, FD/AP, ATC and route assessment. Departure altitude
readouts and chart restrictions use MSL, converted to the airport-relative force
model. Clearance height is distinct from a crossing minimum/maximum and a turn
altitude. Heading legs hold heading; fix legs apply wind correction. Altitude
terminators store the actual observed endpoint after reaching the gate and
passing the runway end. Fly-by lead depends on speed and turn geometry; fly-over
points require forward crossing. Capture records observed position, altitude,
speed and visit order. A missed crossing restriction is not repaired by a later
climb. No normal-flight aircraft motion is assigned by navigation.

A cruise cut requires the initial departure's final segment, track within15
degrees of that segment, cross-track under1500 m, gear retracted, flaps at or below
CONF 1 (Flaps 5 on the nine-detent 737-300), 165–225 kt within the procedure speed limit, bank under10 degrees, vertical
speed within1.5 m/s, clearance height minus30/plus300 ft and3 seconds stable,
with both engines available and no terrain alert. The city great-circle bearing
is retained for cruise/arrival geometry, not used as the initial departure
heading. Rejected requests never move the aircraft.

Normal departure completion requires the actual initial-segment endpoint
crossing with all prior visits in order. It starts continuous geographic flight,
not a cut. Actual force-integrated horizontal displacement advances the spherical
route. Long routes receive climb and descent targets; short terminal transfers
retain the initial clearance. Within destination coverage, a coordinate-frame
rebase preserves geographic position, MSL, velocity, body rates, controls, time,
weather and failures. The accepted warmed destination world is required before
this handoff; otherwise physical flight continues under holding guidance.

Only an explicit player request performs the labelled cruise cut and its camera
presentation. It pauses physics while destination assets load and uses remaining
rather than original distance for an en-route time estimate. There is no automatic
cut. [Implementation and limitations](docs/CONTINUOUS-FLIGHT.md).
The clean210 kt destination entry is28 km from the runway threshold on
the origin-city radial; its incoming track uses the destination great-circle
terminal bearing, not the departure bearing. Terrain-sampled arrival legs arc
around the airport to an off-axis intercept and a heading-aligned final join.
Route guidance commands bounded attitude through the ordinary force model.
It never relocates the aircraft to advance a waypoint. APPR is available on
final; turning/arrival does not preconfigure gear/flaps or fabricate gates.
Mass, engine health/status/spool, system failures, language, practice state and
departure evidence survive the cut. Time advances at an estimated830 km/h.

Aerial previews alter only the camera and freeze physical motion during the
briefing; pause freezes simulation and speech. At actual configured touchdown
and deceleration to18 kt or less with idle levers, the landing assessment is
saved independently of completion. Runway exit and taxi-in use the ordinary
low-speed force integration/nosewheel steering. Each airport has bundled OSM
exit-to-stand alternatives (`*-arrival.json`); the offline graph generator
retains taxiway source IDs and local source endpoint connections. Curated
apron handoffs and aircraft CG stop offsets remain labelled game estimates.
ATC automatically clears the marked route, including other runway crossings
where required. No ground traffic or real operational clearance is implied.
The active landing runway is not re-entered after vacating.

After the whole aircraft clears the landing runway corridor, an explicit
optional taxi cut advances nominal12 kt elapsed time and parks at the assigned
stand, preserving landing evidence and failed systems. Otherwise the player
must stop within8 m, heading within12 degrees and GS below0.8 kt for0.7 seconds.
Crew shutdown turns running engines off without repairing failed ones. The
parking dialogue completes before the final result; a successful city-flight
record requires both genuine stability gates, configured touchdown, origin
permissions/cruise evidence and destination parking. Taxi cannot repair an
invalid landing assessment. Retries remain practice. Existing training and
standalone airport landing practices retain their previous completion rules.

## Changi coastal surface

WSSS / SIN uses its own 02L threshold tangent frame and the same 250 m triangle grid as the other real airports. Derived OSM sea polygons retain island holes; sea-grid vertices sit one metre below the physical waterline to avoid floating-point classification errors. The visible sea is flat at mean sea level relative to the active threshold, and the water contact plane uses that same airport-relative level. Land keeps its own DEM and airport grading. Closed rings are opened consistently before triangulation so island indices remain correct.

A height below the airport reference alone does not create a runway touchdown. Touchdown requires the active runway footprint; off-runway terrain and sea use the swept body, wing and nose probes. This lets an aircraft fly below runway elevation over the sea, then stop at actual water contact. Both Changi practices and all four new city routes are verified using physical control inputs. The ground route approaches 02L from positive local x, with distinct entry and takeoff clearances and a 50 m straight segment after the final alignment turn.

## Global airport frames and coastline performance

Six airport frames use independent runway endpoints, DEMs and coastline derivatives. Directed city flights retain their local-frame departure evidence and require a configured destination landing; continuous geographic flight and an optional remaining-distance skip share that evidence. There is no fuel/range model. The Pacific-centred world map unwraps longitudes, clips source land at its seam and samples great-circle arcs, including polar paths. Map geometry never controls aircraft dynamics.

Marine masks cache shoreline edges in horizontal bands and reject island holes by their bounds. This preserves the original point-in-polygon decisions while avoiding a full traversal of tens of thousands of coastline vertices for each terrain vertex. Shared triangle collision and GPWS still use the same airport-specific grid. Independent source coastline derivatives use length-weighted offshore/onshore votes to classify closed faces, retaining real island and mainland geometry.

## Exterior presentation

Cockpit and exterior cameras share one unchanged physical aircraft. Camera
state lives outside the simulation and never supplies attitude, velocity,
terrain contact or mission completion. View changes release held input and
centre the stick. Exterior view follows yaw with a level horizon; orbit gestures only
move the camera. Pause freezes flight and actuator animation while allowing
camera movement. Retry, airport changes and explicit phase cuts reset camera
smoothing. Shared terrain-height samples and exact static building raycasts
constrain external camera sightlines; these do not alter flight collision.

The original exterior uses actual gear/flap/spoiler positions, servo commands,
engine availability, N1 and negative thrust. Physical pose directly places the
mesh, while shared wheel-group compression drives the existing strut nodes.
Runway body support comes from audited visible GLB vertices; the contact shadow
is a presentation asset. Exterior sound changes only distance/pan gain
on the restored engine source, leaving cockpit timbre and safety calls intact.

## LAX city obstacles and the coastal surface

A compact source-derived city layout supplies the same rotated boxes to
instanced geometry, camera rays, swept aircraft contact and future obstacle
closure. Landmark envelopes are generated by the same pure layout functions
as their source-positioned meshes. Roofs do not enter the DEM or change runway
altitude, stabilization gates or height callouts. The reduced-order building
envelopes conservatively occupy a whole roof volume; they do not represent
interior flying space or exact curved-surface contact. Unknown ordinary
building heights and SoFi's45m canopy top are labelled visual estimates.

City contact checks body, wing and nose/tail probes with continuous segment
intersection. The earliest terrain/building contact wins; a wall strike freezes
at its actual position rather than lifting the aircraft onto the roof. Separate
30-second obstacle prediction uses a20m lateral/12m vertical closure
margin and cannot be suppressed by gear/APPR or a terrain landing exemption.
Independent engine/thrust, flight forces, navigation and mission logic remain
unchanged. Other airports have no new city envelopes.

LAX ocean contact uses the existing exact OSM sea predicate and flat airport-
relative water level. A matching conservative grayscale sea mask hides coarse
250m terrain triangles protruding inside that marine polygon; the actual sea
mesh supplies the visible coastline. Land DEM samples and runway grading are
unchanged. Aerial textures use geographic UVs on the existing terrain geometry,
with feathered detail/boundaries, not a second elevated ground mesh.

## Hold-to-fast-forward control

The game-footer control uses a captured pointer: hold for 2x, drag upwards
20 CSS pixels for 4x, and drag 90 pixels from the initial press for 8x. Release
restores 1x. The long 8x threshold is never shortened for a small viewport. It also works on the ground and during low
approaches while the game is playing. Pause, loss of focus/visibility or
pointer capture, retries, airport loading and results cancel held acceleration.
While dragging, a pointer-transparent scale shows 2x/4x/8x at exactly the same
0/20/90-pixel positions used to select the rate, with the active stop highlighted.
The original high-altitude X shortcut remains separate for compatibility.

`sim/time-acceleration.js` feeds the existing `advanceSimulation` function in
batches no larger than 0.5 simulation seconds. A slow rendered frame at 8x
therefore still runs all 100 Hz force, engine, terrain contact and mission
steps, rather than truncating the accumulated time or assigning a new pose.
Recorded radio/callout playback receives the same selected rate.

Window focus loss releases the stick, keys, touch holds and acceleration while
normal flight continues. A local worker schedules hidden-tab updates; a denied
worker falls back to timers. Elapsed wall time is retained even when callbacks
are throttled. Each callback processes at most two wall seconds through the same
100 Hz model and keeps any remaining time for later callbacks. Background updates
keep scenery/contact preparation current without issuing WebGL draws. Manual
pause and the portrait pause remain explicit stops; no pose is assigned to catch up.

Runway taxi paint is derived from the same operational entry/exit routes as
navigation. Inside the runway/shoulder, yellow lines are offset beside the white
centreline with a 0.9 m clear gap. Exit markings retain at least 60 m of parallel
guidance where the runway footprint allows it; estimated curves are rounded and
clipped to existing pavement. Lead-on paint stays near the unchanged lineup stop.
These marking estimates are not a survey of each airfield's current paint.

## Broad airline route protection

`missions/route-protection.js` monitors stage-two city-flight airborne legs,
including arrival, final and the existing missed-approach route. The distances
are to the current finite segment; future route legs do not excuse a shortcut.
For 40 seconds after a waypoint switch, the immediately preceding leg is also
accepted as part of the fly-by turn. Observed turns extend this window according
to groundspeed, angle and the 24-degree guidance bank, up to 120 seconds.
Airline fly-by capture anticipates the turn radius and roll-in time,
bounded by the lengths of both adjacent legs. Published departure fly-over and
altitude/crossing constraints remain in force. ATC uses the same finite-segment
distance and bounded previous-leg corridor as route protection. This grace pauses accumulation without
erasing prior counters. Game thresholds are4km/120s,8km/45s and12km/15s; each
tier clears after5 seconds at least500m inside its limit. Physics simulation
time drives all counters, so pause freezes them and fast-forward scales them.
Terrain warnings/temporary escape clearance suspend route penalties. An
existing go-around heading uses a fixed maneuver origin and a forward ray;
its subsequent recovery uses the ordinary finite route legs. No clearance,
physical pose, engine state or waypoint completion is assigned by this monitor.
A sustained violation sets a failed result before score recording; actual
terrain/building contact retains priority. Distance/countdown appear in the
existing ATC panel with the recorded generic route reminder. Restricted zones
and map-border enforcement remain deferred. Cruise transition uses the separate
ordered-departure rules described above.

## Historical US1549 tuning

`history/us1549-profile.js` supplies an event-only aerodynamic polar. Optional
flap lift/drag curves and high-AoA drag are evaluated continuously through actual
actuator travel; ordinary missions retain the original polar and lift functions.
Power-off flight can keep a steady airspeed while losing altitude. Energy is
dissipated through force integration rather than a scripted speed decay.

Water impact uses swept authored contacts and actual water-relative velocity and
sideslip. Version 3 tightens the continuous damage envelope, and its entry-quality
score is narrower than the damaged-survival boundary. The reference historical
entry remains survivable with damage. Scores are versioned independently.

The event has six directional thresholds on three physical runway strips. Contact
classification uses actual travel direction, including at strip intersections.
A manual navigation selection provides an extended-centreline intercept and
approach reference; it never supplies control inputs for the player. Gear contact,
heading, sink, attitude, speed, braking and overrun determine a diversion outcome.
Early manual attempts remain practice and safe airport diversions do not complete
the Hudson objective. See [scenario notes](docs/HISTORICAL-US1549.md) for sources,
estimates and numerical/browser acceptance evidence.

US1549 修订 4 的决策指令仍通过同一物理步执行：提前放轮仅改变起落架目标，急转仅临时提高副驾驶坡度目标上限，等待仅保留原指令。正式机场交接保留姿态、动量、失败和构型，独立于河面承诺。选择题排序种子只影响按钮顺序；不影响气动、天气或可达性估算。决策分按实际构型/坡度暴露和当时余量计算，不强制制造失败。

AF447 revision 2 uses an independent A330 polar, a later force-integrated challenge snapshot, persistently distorted measurement-only air data and a 20-second true-state recovery assessment. Measurement validity and stall-warning availability are separate from aerodynamic stall; warning silence never counts as recovery. Runtime order is motion, sensors, warning, shared envelope damage, then assessment, so terminal scores include the current damage. Actual IAS/Mach exceedances still accumulate irreversible lift/control/drag penalties regardless of measurement validity. Teaching is confined to the preflight briefing in both modes. See [AF447](docs/AF447.md) for game presets, source/fact boundaries, recovery envelope and verification. Existing aircraft coefficients and default warning strategy remain unchanged.

### Shared lateral navigation

[Navigation contracts and acceptance](docs/LATERAL-NAVIGATION.md) distinguish
HDG, TRACK, DIRECT and INTERCEPT, actual passage and turn execution. Bounded
bank commands use signed path error, wind and arc curvature through the existing
attitude servo and force integration. Synthetic arrival/recovery geometry uses
tangent circles and straight segments with roll/velocity space reserved. Published
fixes and crossing restrictions are retained. No guidance function assigns
translation or invents passage evidence. Route monitoring follows the same
effective path and retains violation timers across segment/mode changes.

## A330-342 ordinary-flight profile

The independent `a330-342:1` uses a constant 173 t ordinary gameplay load,
a 361.6 m² wing, its own polar/inertia/control rates and two 316.3 kN Trent
772-60 engine presets. Spool has a 4.2 s running time constant; actual spool
supplies force, N1 and visual fan/reverse signals. Departure managed speed is
190 kt, allowing a margin above the 180 kt airline stability minimum.

Its opt-in `geometry-v1` contact profile calculates support from rotated tyre
feet and supplies vertical ground reaction through rotation and rollout.
Contact during rotation with rising centre and upward net force retains the
rolling takeoff phase until separation; it cannot award a landing. The same
physical pose is rendered without presentation lifting. Belly, tail, engine
and wing probes enforce ground clearance. Other aircraft use the integrated
shared runway suspension/contact system; the A330-342 adapter retains its own
calibrated motion/contact behavior. See [A330-342 notes](docs/A330-342.md).

Historical NYC runway slabs at a crossing airport now share the highest source
runway elevation as an explicit flat-platform game estimate. Their surveyed
individual elevations remain in `US1549_PROFILE` and `sourceElevationM`. The
shared platform drives both the actual slabs and runway contact; this removes
a pre-existing 2.7432 m vertical step at the LGA 04/13 intersection. Independent
river surfaces, buoyancy and ditching thresholds are unchanged.
