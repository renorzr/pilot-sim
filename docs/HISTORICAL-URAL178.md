# Ural Airlines 178 · 15 August 2019

## Evidence

[MAK accident record](https://mak-iac.org/rassledovaniya/airbus-a-321-211-vq-boz-15-08-2019/)
and [unofficial English translation of the final report](https://centrostudi-stasa.com/wp-content/uploads/2024/10/MAK.-2022.-FINAL-REPORT-ON-THE-RESULTS-OF-THE-AVIATION-INCIDENT-INVESTIGATION.-Ural-Airlines-178-VQ-BOZ-15-August-2019.pdf).
The [scene notes](../ops/assets/airports/zhukovsky/README.md) pin the translation
hash, frame and station coordinates.

* Pages 8 and 134–136 describe the 82,167 kg A321-211, runway 12,
  CONF 1+F, reduced thrust, VR 166 kt and V2 168 kt. The controller
  warned of birds. Vibration appeared at around one metre after liftoff.
* Pages 137–148 and 156–157 describe near-idle left thrust and an initial
  roughly 20% loss on the right. Following TOGA, right thrust fluctuated
  and averaged 74.5% of rated takeoff thrust. Peak height was about 315 ft.
  The crew began gear retraction at about 120 ft. The cycle had not finished
  when the aircraft touched down at about 136 kt and 8 degrees nose up.
* Pages 58–61 describe initial nacelle contact, a ditch and about 345 m
  of sliding. There was no fire. All 226 passengers and seven crew survived,
  with injuries reported. Simulated safety points do not predict injuries.

## Game calibration

Both modes use the same simulation. The v4 layout opens over Zhukovsky
and moves to stand 3. The stand, pushback, taxi instructions and radio
dialogue are gameplay reconstructions using the existing paved surfaces.
The A321 turns northeast during pushback. Follow the apron lead to the
runway 12 holding point, stop, then wait for tower permission before turning
onto the runway. Stop on the centreline to obtain takeoff clearance.

Skip pushback retains tug release. Skip taxi stops outside the runway.
Start lined up in the briefing goes straight to the takeoff clearance call.
Stage retry (K) restores the current checkpoint, including radio progress.
Use the flight procedures control to show or hide the crew actions.

Optional crew taxi follows the same route under wheel forces, stopping
at the holding point and again on runway 12 for clearance. The 300-second
scenario limit starts at runway readiness.

The game deliberately postpones the recorded one-metre encounter. For a
straight return, project the ground velocity to the first runway edge.
Estimate the earliest touchdown by removing lift immediately and omitting
the flare. Allow 1.5 m/s² horizontal deceleration during that fall and
the A321's 5.8 m/s² manual brake rate plus 2.5 m/s² for resistance, drag
and reverse, with immediate full wheel loading. These optimistic allowances
are gameplay estimates. A strike needs established climbing flight above
30 m and more distance than remains even under these assumptions.

The flock aims 2.2 s ahead once the margin is within 1.4 s of ground travel.
Airport-frame positions depend only on the saved prediction, seed and time.
A swept intersection with an inlet or the forward fuselage commits the
event at the end of that physics tick. A missed flock clears before any new
prediction. The increased damaged drag coefficient (.106 clean), earlier
descent and river turn compensate for extra energy and reduced turning
distance. All crew guidance continues to use stick inputs.

Select reduced thrust,
then arm rotation at 166 kt. About five seconds after the strike select
TOGA and choose the maize field to the left. Retract gear descending through
120 ft. Select idle near the elevated road at station 8.45 km.
Stick movement cancels crew assistance. The player can also fly manually.
A straight-ahead choice or early gear retraction marks a hypothetical run.
Practice and alternate landings on land do not update historical records.

The reduced lever setting (.75), damaged engine capacity fractions (.026 left,
.80 right, then .745 with sinusoidal variation), N1 approximation, extra drag,
lift limits and crew control gains are gameplay estimates. The crew option
commands pitch and roll through the normal stick servo. It cannot set the
aircraft position, velocity, contact state or result. The available flight
energy, steering, gear and idle timing can change the contact point, speed
and slide length. The simulator simplifies the autopilot sequence, compressor
stalls, shutdown at contact and gear travel. It does not reproduce recorder
samples or model nacelle separation.

The solver sweeps body and wheel points against the loaded scene heights.
After belly support, the soft earthen ditch lip yields under the fuselage
(lateral reaction gradient limited to .012). Initial contacts and wheels
retain the terrain normal. Maize slide friction .92 includes ploughing drag.
Contact samples drive the crop mask and flattened stalks. The physical stop
seals the result. Three shots of the stopped aircraft accompany a compressed
evacuation report before the result and replay open. Skipping lets a call
already in progress finish over black. Scores allocate 50 points to
evacuation and damage, 25 to first-contact terrain and 25 to the physical
contact including bank, normal speed and cumulative damage.

In-flight calls reuse fixed-cast recordings from the 1549 library. The
dedicated bilingual rescue calls use the dispatch and responder voices from
the emergency cast. Rebuild them with ops/generate-ural178-rescue.py
(edge-tts and FFmpeg). The dialogue is dramatized. The thrust
loss and evacuation are based on reported events. The left-turn instruction
responds to the player's choice. Guidance is separate on-screen text.
Checkpoints retain the live crew, fire flags and pending lines. Replay stores
one trail per segment with a prefix count per sampled frame. Seeking reads
the recorded state without rerunning ground dynamics.

## Hypothetical Moskva River route

On the 2019 v3 and v4 layouts use the same reduced takeoff and rotation. At about
five seconds after the strike select TOGA, choose Moskva and retract the gear.
The crew turns right, then rolls out along the reach between stations 6 and
7 km. Select idle near 5.5 km. These are gameplay estimates. A late turn,
gear left down or an excessive descent can still cause a loss.

Only the charted river polygon supports ditching. Its surface follows the
scene profile with the same 15 mm offset as the mesh. Local current is
assumed zero. A321 water probes compete with solid ground and obstacle
contacts. The first land contact disqualifies subsequent water entry.
The field drain remains part of the terrain. While afloat the simulation
continues checking the banks and obstacles and requires three continuous
seconds of stable flotation after deceleration. Scoring assigns up to 50
points for evacuation capacity, 25 for staying on the river through the stop
and 25 for entry quality. A successful rescue earns separate river credit
for the selected mode. The middle rescue shot uses a dedicated radio call.


## Zhukovsky ground traffic

Only the accepted 2019 v4 event layout supplies this plan. The nine remote
airliners, markings on their tails and service teams are estimates for the
game. The through aircraft follows the east apron from station 90 to 330 m,
420 m right of runway 12. It owns the crossing at station 210 m until it
parks. The shuttle then runs in both directions. Neither job needs runway
authority. The stand 3 tug, aircraft and radio keep the normal departure
checkpoints.

The terminal access road, bridge and clear stretches of the perimeter road
use the same traffic and vehicle models as ordinary airports. The traffic
clock advances with the dispatcher, excluding time added by explicit skips.
A rewind rebuilds the road traffic to the restored tick. To inspect the
crossing, zoom out and lower the exterior camera during pushback.
