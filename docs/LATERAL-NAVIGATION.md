# Shared lateral navigation

The flight integrator is the only producer of movement. Navigation never writes
position, velocity, waypoint indices to manufacture success, or assessment gates.
The isolated fixtures in the navigation tests define initial conditions; browser
and complete-flight tests use normal controls throughout.

`missions/navigation-path.js` defines local runway-frame geometry (metres, TRUE
radians clockwise from the runway forward direction), contracts, activation,
observations and swept forward gates. Magnetic chart headings remain separate
published labels. An active leg, its turn transition, and completed waypoint
observations are separate records. Checkpoint cloning retains all of them.

| Contract | Guidance | End condition |
| --- | --- | --- |
| HDG | Maintain aircraft heading, without wind correction | Published altitude and DER passage, or cleared distance projected from the frozen activation origin; heading must be established |
| TRACK | Fixed ground line or tangent arc | Actual forward passage within the gate neighbourhood |
| DIRECT | Line to the specified fix from the frozen actual activation origin | Actual forward passage of that fix |
| INTERCEPT | Cleared capture of an identified TRACK/DIRECT; never an implicit HDG wind correction | Forward progress, cross-track ≤300 m and track error ≤5° continuously for 2 s; then NAV |

INTERCEPT is an execution mode attached to the target contract, rather than a
replacement mandatory fix. A radar departure's final HDG has a separately marked
simulator return-to-route leg. The clearance event, ATC label, journey panel and
FMA identify the intercept; selected FCU heading remains a separate selection.
Legal HDG drift has no fixed-centreline route penalty. ATC still monitors heading.

`sim/lateral-guidance.js` closes cross-track and heading/track error through a
bounded intercept angle, wind correction and curvature feed-forward. Bank and
bank-command changes use the active model's roll authority, servo lag, structural
condition and roll effectiveness. Actual attitude, forces and translation retain
the existing physical model. Wind correction is applied once; HDG has none.

`navigation-turns.js` reserves wind, speed and roll-in/out space. It returns full
required tangent distance, remaining entry distance, reserved space for the
following transition, turn direction (including directed long turns), a
sampled arc, predicted duration, and a feasibility reason. It never treats a
clipped distance as a feasible turn. Plans are retained with speed/wind/authority
hysteresis, then frozen during execution. Sustained excessive path error or insufficient bank
after a performance change abandons that transition explicitly and clears a new
intercept; an unpassed mandatory fix remains unpassed. A feasible fly-by starts at its tangent
entry; its passage event is observed at the transition's bisector gate, and its
next leg activates at the exit. Fly-over fixes require a swept forward crossing
within 350 m of the fix. Ordinary forward gates use 500 m. Crossing altitude and
IAS are interpolated from the actual adjacent observations; a crossing altitude or speed violation
fails at that crossing (the existing speed-monitor allowance remains 10 kt), including when NAV was not established.

An infeasible charted turn retains every original fix, turn and restriction. The
pilot receives a separately identified simulator intercept after actual passage.
A missed forward gate produces a bounded-curvature radar recovery upstream of
the SAME mandatory fix, followed by another actual intercept. Recovery segments
have their own progress; they do not complete or skip the original waypoint.

Synthetic arrivals use tangent-circle/straight candidates for the actual entry
position AND direction and a forward final-approach direction at 18.5 km. Their
radius reserves speed, a 20 m/s wind envelope and model roll-in/out capability.
They are terrain sampled on all actual arcs, including the terminal arc, with the existing altitude and
slope allowances. This replaces the short near-reversal dogleg and the A380-only
point deletion. No published departure point is changed by this planner. Synthetic missed-approach
routes first continue the observed heading and reserve complete turn spacing;
their intermediate clearances are terrain checked as well.

FD/AP, ND, journey information, ATC and route protection use the effective line,
arc, recovery or frozen intercept forecast. The ND keeps planned segments subdued
and draws the active path in cyan; HDG forecasts are dashed and have no mandatory
endpoint marker. Merely querying guidance, drawing the ND or opening a panel
cannot advance navigation or mutate its cross-track error. Continuous spherical
navigation similarly has a pure reader and a physics-step observer. Its geographic
handoff rotates physical vectors without changing the flown geography or MSL.

Route protection no longer grants a timer reset or a fixed previous-leg grace
on an index change. Its existing threshold durations and recovery hysteresis
remain. During permitted intercepts it measures the frozen forecast corridor;
during turns it measures the actual arc. An intentional deviation can still
produce ATC warnings; a completed capture does not erase that history.

## Reproducible validation

- `NODE_ENV=test node --test game/tests/lateral-navigation.test.mjs` writes
  `qa/lateral-navigation/physical-matrix.json`: model/speed/turn/wind cases,
  maximum and stable lateral error, capture time, trajectory samples and all
  activation/clearance/turn/passage/capture events. Straight acceptance is ≤300 m
  and ≤5° for 20 continuous seconds. Deadlines are predicted transition time plus
  entry travel and 140 seconds of convergence allowance, fixed before execution.
- The matrix includes A319/A320/A380 at 200/250 kt, ±90/120/170°, opposite
  crosswinds, fly-over, directed 270° turns, real control-induced deviation and
  recapture, legal HDG drift, sixty runway contracts and hgh-ctu 06/07 departures.
- `navigation-turns`, `departures`, `route-protection`, `multi-runway`,
  `auto-cruise`, `continuous-flight`, `levels`, `airline-aircraft` and the full
  `npm --prefix game run test:flight` protect the surrounding behavior.
- `PILOT_CDP_URL=<CDP> node ops/check-lateral-navigation.mjs <static-build-url>
  hgh-ctu 06 ap` chooses airports/runways through native menus, flies lineup and
  takeoff, operates configuration and AP, and waits for actual stable capture.
  Use `07 fd` for hand flying the FD, or `06 recovery` for a real manual deviation
  and AP recovery. `sha-pvg 36R continuous 16L` retains the real continuous flight
  through the independently selected destination frame and actual arrival capture.
  It records loading stages, network statuses, active rendering,
  physical samples and screenshots under `qa/lateral-navigation/`. It does not
  suppress rendering or use flight debug setters. A loopback static server is
  only an internal test harness; Backend owns the acceptance-site deployment.

`node ops/trace-lateral-navigation.mjs hgh-ctu 06` records every 100 Hz airborne
physical step as NDJSON, including clearance, heading/track, actual pose,
MSL/IAS, signed error/progress, bank command, passage evidence and monitor timers.
The companion summary contains all mode/leg switches; `07` supplies the default
runway comparison. These traces use the ordinary control-only numerical pilot.

## Arrival clearances and ILS

Hongqiao to Pudong 16L offers a simulated short approach joining final at
14.5 km. Keep the standard path or request longer vectors to a 24.5 km join.
The offer is rechecked on selection using the actual position, ground track,
speed, wind, roll capability and terrain corridor. The short route must save
distance to the threshold compared with the remaining cleared route.
Clearance changes retain flown waypoint evidence. A pending mandatory fix,
in-progress transition, or active navigation recovery can defer a change.
A new clearance anchors its first leg at the observed aircraft position.
After receiving the short route, a high-side G/S indication calls for an
extension or go-around if the approach cannot be stabilized.

APPR arms capture while retaining the cleared NAV or selected HDG and
altitude. LOC checks the actual ground track and available turning space.
G/S requires an established LOC and low-side convergence within descent
capability. The two modes have independent capture and tracking timers.
The landing checklist and actual configuration, speed and path are evaluated
independently at 1,000 and 500 ft. A go-around archives the previous attempt,
then uses the flown climb and terrain-checked return before a new assessment.

The full ILS lesson offers standard, high-and-fast and late starts. From the
high-and-fast start, select a lower speed and altitude early and use gear drag
as soon as the airspeed allows. From a late join that cannot stabilize, use
TOGA, climb and continue following the ND back to final.

The native browser checks `ops/check-approach.mjs <static-build-url> standard`
and `ops/check-approach.mjs <static-build-url> late` stop after both stable
gates. For the airline clearance flow use
`ops/check-lateral-navigation.mjs <static-build-url> sha-pvg 36R short-approach 16L`.
These checks use `PILOT_CDP_URL` and leave telemetry under the local QA run.
