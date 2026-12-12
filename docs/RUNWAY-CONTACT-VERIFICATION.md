# Runway contact verification

This ticket replaces ground rendering offsets and fixed-height liftoff/landing with shared contact dynamics. No GLBs, UVs, livery payloads, water-force coefficients or archived numeric baseline files were rewritten. Body support vertices come from the pinned GLBs; suspension travel, inertia, damping and damage calibration are game estimates.

## Browser evidence

Chromium ran real keyboard/pointer input from explicit pre-flight fixtures through production fixed-tick dynamics, the shared input map, actual GLB/KTX2 animation, cockpit eye and runway surfaces. WebGL rendering remained enabled throughout. The software GPU used a reduced pixel ratio; mesh geometry, contact probes and physics were unchanged. Every resource request in these isolated scenes was local. A330 uses the labelled QA fixture and remains unavailable in ordinary airline selection.

All 12 cases passed: four normal takeoffs, four excessive rotations and four landings followed by actual touch-and-go. Normal cases had no body-contact events; excessive rotations generated geometry-based tail-contact events. The binary scene bundle SHA-256 was `44f8b4ac0f736ce1353cff4a5a3abc5bf91d3a179d4cbaf54a002e348a4ba329`.

| Model | Normal takeoff frame | Minimum tyre gap (mm) | Maximum GLB/physics tyre error (mm) | Liftoff Δ vertical speed / 10 ms (m/s) | Touch-and-go departure time (s) | Excessive-rotation contact |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| a319 | training | -0.000 | 2.001 | 0.001470 | 34.75 | tail-57 |
| a320 | daxing@35R | -0.000 | 2.001 | 0.002990 | 35.09 | tail-105 |
| a330-203 | lax@6L | -0.000 | 5.939 | 0.003391 | 39.87 | tail-82 |
| a380 | changi | -0.000 | 4.371 | 0.005084 | 34.27 | tail-54 |

The tiny negative tyre gaps are floating-point roundoff. Across the four normal headless takeoffs, the largest accumulated split correction in a 10 ms tick was 3.82 × 10⁻⁶ m; support did not rely on a large position projection. Touch-and-go times belong to each independent fixture, not elapsed time after touchdown. Each tyre's gap, load, compression, body gap, bounded correction, camera eye and before/after liftoff state are retained in `qa/runway-contact/browser/<model>-<case>.json`; actual rotation, touchdown, liftoff and strike captures accompany them. The directory is intentionally Git-ignored. Run `node ops/check-runway-contact.mjs` to regenerate the complete matrix; optional filtering and `--resume` are for development recovery.

## Automated coverage

- All four aircraft: static support without a launch, continuous nose/main-wheel unloading, single-side main contact, heavy incoming sink, and sustained early rotation without body/tyre penetration or numerical launch.
- Actual GLB tyre vertices versus physical support over pitch, bank and nose-steering combinations, within 1 cm. Browser raycasts also compare the actual rendered pavement to the physical surface (normal cases differ by less than 5 × 10⁻¹³ m). A330 spin animation preserves both axle centres.
- Sixty airport/runway directions, all rendered source strips, training pavement, Changi 20C, continuous historical LGA crossing slabs and independent ocean/water behavior.
- Pure rotational tail sweep; identical pitch at a different height produces a different contact result. Severe actual body impact fails; sustained contact produces one event with incoming speed, impulse, sliding distance and damage.
- Initial rotation recontact versus an established landing cycle, landing rebound without a duplicate touchdown/departure, and a later positive-force go-around. Labelled ground cuts preserve prior contact damage and events.
- Checkpoint contact state, optional compact Float32 replay channel and sparse events; legacy packed strides and archived baseline files remain unchanged. The full-hour recording memory check remains below its existing 40 MiB limit. All 18 replay checks, including complete JFK→Daxing flights with 0/1/2 arrival-taxi retries, passed after the contact-phase fix.

`node ops/audit-runway-geometry.mjs` independently verifies frozen body support vertices against the pinned GLBs. `game/tests/runway-contact.test.mjs` writes detailed normal-takeoff physics evidence to `qa/runway-contact/physics.json`. Original ground-height and rendering-offset assertions were replaced with contact invariants; remote airborne and independent water baselines retain exact comparisons.

## Integration checks

The final production static build also passed the actual menu → training lesson → TOGA → keyboard rotation → gear retraction → stable-climb completion path. GLB, KTX2 paint and WASM decoder requests returned 200 from the local static build. Existing production audio packs were fetched from the configured OSS origin; they are explicitly recorded separately, not represented as local assets. There were no browser exceptions or failed resource requests. Evidence is in `qa/runway-contact/application/report.json` and its captures.

Final broad regression and build outcomes are recorded in the ticket delivery report. The Backend owns publication to the registered acceptance site; this work does not replace that site, push, or merge the default branch.

## Recovery and default-branch integration

The current ticket contains default-branch commit `fb01b5a`. Its check orchestrator
registers the new contact regression and GLB geometry audit, so both the complete
flight entry and build retain the audit. The archived pre-orchestration test-file
fixture remains unchanged; its retention assertion permits additional registered
regressions while still requiring every original file in its original order.

The remaining coastal-circuit failure was an actual route deviation, not a terrain
warning: the test pilot reached the 1100 ft turn gate past the first waypoint and
overshot the following leg by 2078.67 m. The fixture now flies the existing
angle-of-attack-limited initial takeoff climb through that gate using control
inputs. The original clearance, terrain, ATC and mission-completion assertions
remain intact and the isolated case passes. No production guidance or ATC
tolerance was changed to obtain this result.

The recovered browser evidence was compared with the frozen production source
file hashes and rebuilt scene hash. All production files and the complete scene
hash above match; only package/check wiring and the headless test pilot changed.
All twelve original keyboard/pointer cases were therefore retained by the
hash-checked resume path, along with the successful production-menu flight.
Recovery diagnostics and new validation logs live in the ignored
`qa/runway-contact/recovery/` directory.

Final integrated checks passed:

- `test:flight`: all 101 registered flight files, 1265 checks, zero failures;
  2121.88 s including independent preflight validation.
- Standalone runway-contact regression: 28 passed; orchestration regression:
  16 passed, including complete inventory and original-matrix retention.
- `build`: passed all offline asset, geometry, source-data and packaging gates.
- `test:sites`: independent build, four adapter checks and actual HTTP entry
  asset/path verification passed.
- Default-branch ancestry and whitespace checks passed. No acceptance-site
  service, Caddy configuration or deployment recipe was replaced. Internal QA
  ports 18127 and 18128 are closed; the browser evidence remains on disk.
