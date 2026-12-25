# Aircraft foundation

The shipped A319, A320, [A321-211](A321-211.md) and [A380](A380.md) use the shared aircraft runtime. Adding
another model requires its own calibrated definition, authored
geometry and verified systems; the foundation does not make an A320 preset an
accurate C919, 737 or widebody.

See [configuration warnings](CONFIGURATION-ALERTS.md) for takeoff and approach inputs, model-specific thresholds and aural acknowledgement.

## Definition and adapters

`game/src/aircraft/definitions/` owns each model's synthetic performance
coefficients, engine layout, actuator rates, flap/speed tables, capabilities,
cockpit selection, contact geometry, visual bindings and authoring parameters.
`registry.js` validates and freezes definitions. Runtime consumers resolve the
definition from `state.aircraft`; they do not mutate a global selected aircraft.

The shared force integrator, atmosphere, failure state, input centring,
recording, loading and resource disposal remain common code. Engine integration,
audio voices, fan/reverse bindings and extra replay engine channels support a
declared engine count. A non-playable four-engine fixture exercises those paths;
the separate A380 tests also fly its actual registered profile and exercises.

`adapter-ids.js` declares the installed control, thrust and cockpit adapters.
`sim/controls.js`, `aircraft/systems.js` and `aircraft/cockpits.jsx` implement their
respective dispatch. The current `rate-servo-v1` and `detent-autothrust-v1` preserve
the game's existing response; they are not manufacturer flight-control laws.
The `a320-v1` cockpit adapter retains the existing instruments, photographic
frame and controls. The simplified `a380-v1` adapter shares that layout with
four-engine gauges. A different cockpit/system architecture needs an adapter,
not a manufacturer-name branch scattered through the simulation.

`aircraft/rig.js` compiles model node bindings once and applies actual actuator,
engine and control state. It never writes physical motion or mission evidence.
Contact, camera eye, closeup focus, silhouette, smoke and shadow geometry are
resolved from the same definition. Variants can override contact anchors.

## Shared modelling tools

`ops/aircraft_geometry.py` supplies common Blender material, mesh, loft, tube
and coordinate helpers. `ops/build-aircraft.py` dispatches a registered trusted
template; `ops/aircraft/a320.py` owns A320 construction. The definition supplies
the A320 fuselage/wing stations and UV contract.

This shares construction tools and conventions rather than stretching one mesh
into every aircraft. New airframes can reuse helpers while owning their shape,
dimensions, joints, UV layout and contact anchors. GLB roots use metres, X right,
Y up, nose -Z. Released model/UV/paint versions remain immutable.

```sh
blender -b --python ops/build-aircraft.py -- --model a320 \
  --output-dir /tmp/aircraft-review --skip-preview
node ops/build-aircraft-check.mjs /tmp/aircraft-review/skyline-320-uv1.glb
node ops/check-aircraft-liveries.mjs
```

The foundation migration reproduces the existing A320 GLB byte for byte. Runtime
still loads one selected geometry/paint combination, with unchanged texture
resolution rules; registering data does not load every aircraft model.

## Identity, missions and replay compatibility

`aircraft` stores `model`, `definitionVersion`, `assetVersion`, `variant`,
`livery`, `liveryVersion` and `uvLayout`. New flights, checkpoints, retries,
historical presentation and replay retain that identity. Appearance or engine
count changes create a recording segment boundary. Twin-engine recordings keep
their existing packed columns; additional engines use optional sampled channels.

Missing identities in old checkpoints/recordings resolve to original A320
definition version 1, even if the future menu default changes. An explicitly
unknown model/version fails validation. Keep released definitions and resources
available when adding revisions; never silently reinterpret a recorded flight
using new performance coefficients.

Existing lessons explicitly declare A320 compatibility because speeds, faults,
assessment and dialogue were calibrated for it. US1549 retains its event-specific
flight/water tuning and historical appearance. Selecting another definition
alone must not make those missions claim compatibility. A380 uses its own presets within the unified Flight Training collection. The `AIRFRAME`, `FLAPS`
and contact constants retained for older tooling are default-A320 compatibility
exports; new runtime code should resolve the active definition.

## Aircraft selection in airport operations

The unified airline map selects A319, A320 or A380 for both directional flights
and individual airport takeoff/landing practices. Selection is remembered locally;
training lessons and historical events keep their authored aircraft. Unsupported
routes/practices remain disabled with an explanation, without silently changing
models. In the current game calibration, A380 needs a runway at least 3000 m long
and 45 m wide, excluding LGA. This is a gameplay availability rule, not an aircraft
operating approval or certified dispatch calculation.

`missions/aircraft-selection.js` owns validated game loads (A319 64.5 t, A320
64 t, A380 380 t), model speed windows and availability. The selected definition
supplies rotation speed, arrival speed, approach speeds, engine count, ground
height and systems. The A380 uses the existing 380 t landing calibration for its
entire airport-operation flight; cruise cuts preserve mass, identity and damage.
A380 training and QF32 retain their separately authored loads. Destination
prefetch and readiness load the selected aircraft from the outset.

`missions/aircraft-ground.js` derives stable model-specific ground routes without
editing surveyed pavement: A380 CG stops 22 m farther back at stand/hold anchors
so the nose stays at the same reference line. On LAX taxiway C a short 3.5 m
runway-side clearance offset avoids a source service building while keeping the
main wheels on the authored pavement. Arrival stand leads use the same rule.
Synthetic A380 arrival guidance removes a near-coincident pair of fixes when
already near the final approach side; scenery coverage and physical turn
integration remain unchanged. These guides are not published STARs.

Legacy A320 records retain their existing keys. A319/A380 best scores live in
`aircraftRecords` under mission/model keys, and next-mission navigation keeps the
selected aircraft while skipping incompatible missions. Checkpoints, retries and
replay continue to retain the complete aircraft identity.

`tests/airline-aircraft.test.mjs` checks availability, scores, preference denial,
source-building clearances, manual widebody taxi, actual-control airport
practices, full directional flights and a continuous A319 LGA/JFK handoff.

## Adding an aircraft

1. Author a definition with a new ID and version, register it in `registry.js`,
   and supply measured/calibrated game parameters and geometry. Extend validation
   when introducing a new field or adapter.
2. Reuse an installed system/cockpit adapter only when its behavior applies;
   otherwise implement and register the required adapters and UI translations.
3. Add a trusted model template, versioned GLB, its UV-specific paint catalog,
   and animation bindings. Validate all declared nodes and geometry anchors.
4. Calibrate compatible missions, faults, guidance, sounds and cameras. Add model
   selection only once the aircraft and missions are ready for play.
5. Verify force integration, engine failures/reverse, contacts, actuator timing,
   audio playback, checkpoints, legacy recordings and real browser controls.

`game/tests/aircraft-foundation.test.mjs` includes six deterministic trajectory
comparisons against a fixture captured before migration, plus definition,
four-engine, adapter/rig and replay identity checks. Do not regenerate
`tests/fixtures/a320-before-foundation.json` just to accommodate a regression.

A330-203 v1 is scoped to AF447. Its independent single-deck widebody authoring template, two-engine rig, UV layout and game polar are documented in [AF447](AF447.md). It is not selectable for uncalibrated ordinary airline missions.

The independent [A330-342](A330-342.md) adds the `a330-342-uv1` paint catalog,
Trent 700 geometry and an opt-in geometric wheel/body contact profile. The
ordinary planner carries complete model/definition/asset/UV/paint identities
and offers only compatible paints; paint preferences are stored per model.
Airport compatibility belongs to the definition, including runway dimensions,
lineup remaining distance, required ground connections, arrival arc policy and
explicit airport clearance offsets. Ground adaptation caches include complete
model/definition identity. `aircraft-review.html` presents the actual two
compressed atlases and model using the shared read-only rig.

## Runway geometry contract

The `geometry.runwayContact` contract separates wheel axle centres and radii
from legacy water/replay bottom markers. Strut groups own retraction pivots, axes,
travel and existing rig-node bindings. Their shared compliance produces the physical
compression signal consumed by `aircraft/rig.js`. Pitch/roll inertias and suspension
parameters are documented game estimates. The pinned GLBs are the geometry authority:
`node ops/audit-runway-geometry.mjs` verifies body support vertices within 1 cm for every visible structural variant; hidden wingtip meshes are excluded.
Use `--write` only after intentionally auditing a new authored model; retain original
UVs, materials and historical asset versions. A330's carrier animation uses runtime
per-axle spin pivots to preserve all tyre centres during rotation.

See [PHYSICS](../PHYSICS.md#runway-contact) for unilateral support, runway datums,
body sweeps, touchdown classification, water isolation and optional replay channels.

A330-342 retains its explicit `geometry.groundContact: geometry-v1` contract
from the fixed ordinary-flight result. That adapter owns its tyre support,
rotation and body clearance; it does not create suspension or replay channels.
Other definitions must supply the complete runway contact contract and retain
its validation. Both adapters render the actual physical pose without lifting.
The GLB/tyre audit for geometry-v1 is in `game/tests/a330-342.test.mjs`; the shared
runway support-vertex audit reports that separate owner explicitly.

## Airbus high lift

The five lever detents are 0, 1, 2, 3 and FULL. On departure use F or the
+ button to set takeoff flaps. Shift+F or − retracts one detent. FLAPS shows
the lever, CONF the surfaces. Only the trailing edge moves automatically
between 1 and 1+F. The lever stays at 1.

| Model | Slat ° at 1 / 2 / 3 / FULL | Flap ° at 1+F / 2 / 3 / FULL | Retract ≥ kt | Extend ≤ kt | VFE 1 / 1+F kt |
| --- | --- | --- | ---: | ---: | --- |
| A319 | 18 / 22 / 22 / 27 | 10 / 15 / 20 / 40 | 210 | 100 | 230 / 215 |
| A320 | 18 / 22 / 22 / 27 | 10 / 15 / 20 / 35 | 210 | 100 | 230 / 215 |
| A321-211 | 18 / 22 / 22 / 27 | 10 / 14 / 21 / 25 | 210 | 100 | 235 / 225 |
| A330-203 | 16 / 20 / 23 / 23 | 8 / 14 / 22 / 32 | 200 | 100 | 240 / 215 |
| A330-342 | 16 / 20 / 23 / 23 | 8 / 14 / 22 / 32 | 200 | 100 | 240 / 215 |
| A380-800 | 20 / 20 / 23 / 23 | 8 / 17 / 26 / 33 | 212 | 205 | 263 / 222 |

References and assumptions for these game profiles

- [EASA.A.064, sections 1–3](https://www.easa.europa.eu/en/downloads/16507/en)
  supplies the narrowbody schedules. The A320 uses the 35° FULL option.
  A321-211 uses the higher VFE option consistent with its existing 235 kt
  placard. [ATA 27 training, extension and retraction in flight](https://pdfcoffee.com/a319-a320-a321-technical-training-manual-mechanics-electrics-amp-avionics-course-27-flight-controls-4-pdf-free.html)
  gives the 100/210 kt logic. The game includes equality at the lower edge.
- [A330 FCOM 1.27.50](https://cockpitseeker.com/wp-content/uploads/goodies/ac/A330/330FCOM1.pdf#page=507)
  gives the 200 kt retraction and 100 kt reset. Both engine variants use
  the [A330-200/-300 VFE table](https://openairdocs.org/files/sha256/f7/92/f7921ce6875fc2fc8c3f765a120e7938eb14ca2bde58743687b0c6913825a0ee#page=34)
  with the 16/8/0 option for 1+F. CX780 retains its separate CONF 2
  load relief and warning schedule.
- [A380 Flight Deck and Systems Briefing, Slats and Flaps](https://studylib.net/doc/25256268/a380-briefing-for-pilots-part-2)
  specifies automatic extension in CONF 1 at 205 kt and retraction in
  1+F at 212 kt. The [briefing's speed table](https://www.scribd.com/document/904053576/A380-FD-Systems-Briefing)
  supplies the angles. Slowing just below 212 kt retains CONF 1.

The simulator uses indicated airspeed as a low-speed CAS approximation.
In the band between the two thresholds, selecting 1 on the ground or from
2 commands 1+F. Extending from 0 in flight commands 1. With the lever held,
the last command survives liftoff and speed reversals. Above the upper edge
even a 2→1 selects slats only. Extension commands still check the lever
speed table. Other detents retain the game's existing speed limits.

The calibrated polars represent coupled detents. The model allocates 35%
of the first notch to slats, using the difference between actual slat angle
and the angle expected at the current trailing-edge position. QF32 already
accounts for lost slat authority in its damaged polar. The split, actuator
rates and 5 kt managed-speed increment for slats alone are gameplay
estimates. These profiles do not model the full SFCC or aircraft-specific
options beyond the selected schedules.

Checkpoints store the lever, last processed lever, 1+F command, slat degrees
and continuous flap position. The recording preserves the packed flap
columns and adds an optional high-lift channel. Commands step and physical
positions interpolate. Legacy recordings retain the coupled animation.

## Airbus FCU

The simplified cockpit keeps the existing photographic aperture. The A319,
A320 and A321-211 share one grid, the A330-203 and A330-342 share a second,
and the A380 uses a third. The grids redistribute width between readouts
while keeping the same step keys and mode bank. All use these windows from
left to right.

| Window | Cells | Selected value | Managed or unavailable |
| --- | --- | --- | --- |
| SPD | 3 + dot | Knots, padded to three digits | Managed shows `---` and a dot. AF447 shows `---` without a dot. |
| HDG | 3 + dot | Rounded degrees wrapped to 000–359 | Active lateral path or LOC capture shows `---` and a dot. Arming APPR alone leaves HDG visible. |
| ALT | 5 + dot | Zero-padded MSL feet | Managed vertical path or G/S capture adds a dot and keeps the number. |
| V/S | sign + 4 | FD/AP command converted from m/s to ft/min, including `+0000` | `----` on a managed vertical path or without a usable command. |

The simulation has no independent V/S selector. The PFD and exterior metrics
continue to report measured vertical speed. QF32 overrides take precedence
before the next guidance update. The FCU switch controls only the panel feed
(`systems.fcuPowered`, default on). The game treats emergency electrical
operation as loss of this feed. The 737-300 uses its own bus and MCP rules.

For a focused visual check, use the local game test fixture and CDP described
in [Development](DEVELOPMENT.md). Run `node ops/check-fcu-fit.mjs` for shared
geometry and `node ops/check-airbus-fcu.mjs a319 a320 a321-211 a330-203 a330-342 a380 737-300`
for model checks. The latter accepts individual models for retries. It saves
the actual panel frames and corresponding state readings under the QA run.
