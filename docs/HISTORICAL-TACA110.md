# TACA 110 · Michoud, 24 May 1988

The [FAA accident overview and site photographs](https://www.faa.gov/lessons_learned/transport_airplane/accidents/N75356)
describe heavy precipitation near 16,500 ft, about 30 seconds of heavy hail,
dual flameout, unsuccessful windmilling, APU-assisted ignition below idle
and engine shutdown. The crew considered ditching, saw the levee after
breaking cloud and landed without injury to 38 passengers and seven crew.
See also the [NTSB brief](https://www.faa.gov/sites/faa.gov/files/2022-11/NTSB_TACA_Brief.pdf).

## Playable adaptation

The game compresses the descent into the last 595 m of height and starts at
227 kt. Automatic crew actions leave the pilot free to steer, configure and
flare. Rain, hail, gusts and visibility follow simulation time. The alternate
water outcome is hypothetical. At dual flameout, the captain declares Mayday three times, identifies
TACA 110, reports loss of thrust in both engines and announces a forced
landing. New Orleans ATC acknowledges and gives the flight priority.
Both lines and the four existing crew lines (power, restart, assess and
brace) are dramatizations, not cockpit or ATC transcripts.

The dry bilingual takes in `public/assets/history/taca110/` use the existing
captain (Fish h / Guy) and a separate controller (Fish e / Aria). They use
the historical voice processing chain (−18 LUFS target, mono 24 kHz MP3,
live cockpit/VHF routing). The script, spoken callsign, measured durations
and content identities live in `game/src/history/taca110/voice-assets.json`.
The exchange waits for the current transmission without delaying engine
work. The flameout checkpoint includes the queued pair. The APU checkpoint
retains playback progress. Final practice skips the encounter. The default
replay presents the accepted flight and omits extra camera cuts that would
repeat part of the exchange.

The v1 westbound local frame uses the [approximate site](https://en.wikipedia.org/wiki/TACA_Flight_110)
at 30.01028 N, 89.92833 W. The straightened waterway on the left, repeated
industrial bays to the right, 400 m channel width, 5 m crest, 32 m top width,
24 m slopes and 2050 m usable length are estimates inspired by the FAA photos.
Pale turf identifies the landing area. The darker ends are outside it. There
is no ILS. All surfaces and buildings use local metres. The scoring model uses
first loaded contact, peak lateral deviation, a sustained stop and damage as
a proxy for occupant safety. It cannot predict injury counts.

Guided and challenge share the same dynamics. Aim west, lower the gear on
breakout, extend flaps as speed permits, watch vertical speed and flare
over the crest. Three optional final presets let players practise the crest,
bank or hypothetical channel entry. The full scenario begins with flaps UP.
All three practices start at [Flaps 30](737-300.md#flaps-and-leading-edge-devices).
Stage retries preserve the accepted
recording prefix. Only an uninterrupted safe levee stop updates historical records.

## Emergency radio after an accident

The fictional controller, dispatcher and rescue unit speak after the flight
recording is sealed. A levee excursion or destructive landing sends crews to
the service road. Fatal water contact, including a subsequent bank collision,
or an unstable float calls for boats. A safe stop and a survivable ditching
go directly to the debrief, even though the latter does not clear the mission.

The fade and transmission clock leave the replay cursor at its initial sample.
Press P to pause the radio, Space to skip to the debrief, K to retry the stage
or R to start the whole flight again. Switching language repeats the current
transmission. The four local mixes use the emergency cast in
`game/src/failure/cast.json`. To author a new edition, run
`node ops/qa/run.mjs run -- python3 ops/build-taca-failure.py` with
`ops/requirements-tts.txt`, FFmpeg and ffprobe installed. Commit the generated
`failure-assets.json` with its content-addressed audio. The generator measures
MP3 encoder delay before assigning the subtitle offsets.

## Michoud v2 · reconstruction notes

New departures use `michoud-1988-v2`. The v1 frame is still registered for
replay and saved-stage restoration. The frame ID and airport layout revision
select geometry independently of the scoring rules revision. Aim at **257°
true**, down the strip toward the western slip. Water level is zero in this
local simulation. Use the change from pale grass to darker sloping grass
to judge the usable width. The service road inland is outside the crest.

### Evidence and registration

* [FAA, N75356](https://www.faa.gov/lessons_learned/transport_airplane/accidents/N75356)
  pairs Thomas Moore's copyrighted aerial view with the NTSB ground view
  from the 1988 accident file. Only visual relationships were used, including
  the cross-channel, the strip on the right going west, reeds and the
  grassy fall toward the road. The FAA page gives no precise photo survey
  or capture date for the aerial. No image pixels are redistributed.
* [USGS Little Woods, LA, 1:24,000, sheet 332606](https://prd-tnm.s3.amazonaws.com/StagedProducts/Maps/HistoricalTopo/PDF/LA/24000/LA_Little%20Woods_332606_1967_24000_geo.pdf)
  is federal public-domain cartography. The sheet is dated 1967 and revised
  in 1994. Its revision postdates the event, so small changes between the
  two epochs cannot be resolved. This is the source for the plan and spot
  elevations. Modern imagery does not determine the landing corridor.
* [NASA/MSFC 6864883, 1968](https://commons.wikimedia.org/wiki/File:Aerial_View_of_Michould_Assembly_Facility_(MAF)_-_GPN-2000-000046.jpg)
  is a US federal public-domain photograph. Looking south from Gentilly
  Road, it confirms the low, broad assembly roof, contrasting high bay and
  canal behind. No logos or textures were extracted. The oblique image was
  used for relative massing only.

To reproduce the manual digitization, render page one at 2.5 pixels per
PDF point, then use the crop from (1880,3280) to (3100,4320). At map
scale a pixel is about 3.38 m. Image coordinates (u,v) increase right and
down. Subtract (628,641), rotate the image east axis by about 13 degrees
to follow the levee and measure X to the pilot's right, Z aft. The model
uses X = 3.38 (−0.222 Δu − 0.975 Δv) and
Z = 3.38 (0.975 Δu − 0.222 Δv). The graticule gives an approximate
geographic tie at 30.01165 N, 89.91855 W. Sheet distortion, datum and
hand picking limit absolute accuracy. Allow roughly 100 m for geographic
registration. This is a working allowance, not a measured confidence bound.

| Feature | Crop pixels | Local X,Z m (rounded) | Model interpretation |
|---|---|---|---|
| Western turn and 14 ft label | 334,706 | 6,−1018 | crest ends at 0,−1000 |
| Eastern turn and 15 ft label | 887,580 | 7,899 | crest ends at 0,880 |
| Mouth of Michoud Canal | 905,587 | −30,953 | near bank −40,952 |
| Opposite bank | 790,686 | −270,500 | −273,517 |
| Assembly hall, south corner | 704,268 | 1172,530 | rotated envelope |
| Saturn Boulevard bend | 462,575 | 342,−498 | road centre |

The two end residuals are about 19 and 20 m. The playable reach trims
the turns. Hand-traced water edges are simplified by tens of metres.
The 14 and 15 ft marks suggest a rise of about 0.30 m over 1.9 km.
Using these elevations relative to the simulated water, the intervening
undulations, the 25–32 m crown width, the 8–10 cm crossfall and toe
positions are estimates. The mapped bank-to-inland-edge envelope and the
car in the ground photo constrain scale only. They do not resolve an
exact shoulder, tidal stage or measured transverse slope. Small marsh cuts,
outlying development, ancillary sheds, roof heights, vegetation and all
terrain beyond the crop are interpretive. Distant bridge structures are
outside this reconstruction. No live maps or additional network assets
are required.

The triangle planes in `surface.js` drive mesh vertices, strut and body
sweeps, water membership and height queries. Road paint and plants have
no separate solid volume. The rain and hail clock, cloud shading and
loaded-axle traces are deterministic. Traces are indexed once per replay
segment and filtered by simulation time when seeking.
