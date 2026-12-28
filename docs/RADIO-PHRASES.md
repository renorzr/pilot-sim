# Recorded radio phrases

Routine radio uses reusable phrase recordings in both languages and all five
approved Chinese voices. A recipe retains the exact dialogue text, speaker,
ordered phrase IDs, measured duration and a content fingerprint.
[Training flights](#training-flights) and [scheduled flights](#scheduled-flights)
use two-digit groups. Continuing and sentence ending intonation use different
entries, and recordings are not shared between pilot and controller roles.
Dynamic declarations keep the full emergency signal together. Safety callouts
and historical performances retain their complete recordings.

`game/src/comms/phrase-catalogue.json` contains recipes and asset identities.
`phrases.js` resolves the selected language and actor without substituting voices.
`phrase-audio.js` downloads mono 24 kHz PCM WAVs, caches shared fragments and
concatenates their samples with 90 ms Chinese / 70 ms English gaps. Speech is
never sped up to fit a transmission. The result plays through the existing media
element and VHF effects as one continuous recording, with one PTT envelope.
Cockpit/exterior changes adjust only the live filter.

The player prepares active/pending transmissions and the selected airport's
routine radio in advance. Shared PCM and assembled audio each have a 16 MiB LRU
budget; the latter also has a 40-recording limit. The current recording is pinned.
Both caches live for the audio session and are released on disposal. For calls
with a dynamic flight number, the player retries a failed WAV once and skips
the transmission if the retry fails. Other calls can use a complete fallback
when a download or format error occurs. For migrated recipes,
this fallback is encoded from the same shared phrases in advance, so cold and
warm playback retain the same delivery. Uncertain source cuts retain the complete
approved take. The queue reserves the longest measured performance. Late download
completion cannot replace a current line. Pause, time acceleration, ducking,
language changes and replay seek still use the same media clock.

Live recordings retain the audio selection as ephemeral `audioSource` metadata;
replay keeps a complete take when that was the performance originally heard.
These choices do not alter aircraft physics or persist the flight recording.
Playback diagnostics expose assembly mode, phrase count and cache byte usage.

## Authoring

To migrate existing approved performances, materialize the pinned
`radio/en`, `radio/pilots` and `radio/phrases` asset groups using
`node ops/asset-store.mjs pull --group GROUP`. Run both stages in one batch.

```sh
node ops/qa/run.mjs run -- sh -ec 'node ops/export-radio-phrase-sources.mjs && python3 ops/build-radio-phrases.py'
```

Authoring needs FFmpeg, NumPy and
faster-whisper with the tiny/base multilingual models. ASR aligns known text;
cuts prefer quiet phrase boundaries with short fades. Low-confidence boundaries
retain the original complete performance. Source hashes invalidate alignment
caches under the batch’s `radio-production/` directory. Previously verified
alignments are read from the authoring archive by source hash. No ASR, TTS or credentials are used
by the game or a normal checkout's tests/build.

Approved LGA/JFK phrase cuts and independent donor takes are retained in the
formal phrase pack with source hashes and cut ranges. The temporary audition
page, its assets and its one-time import tools have been retired.
`node ops/compile-radio-phrase-fallbacks.mjs` encodes complete cold-start
fallbacks from the same shared samples, deduplicated by recipe and content.

New combinations can use `node ops/compose-radio-phrase-recipes.mjs recipes.json`.
Input is an array with `clip`, `group`, `language`, `actor`, `role`, `text`,
`parts` (reviewed phrase IDs) and optional `gapMs`. The tool validates text and
speaker consistency, builds a complete fallback from the same phrase samples,
and updates the catalogue fingerprint. A new combination requires no new
whole-sentence performance. Record missing airport/clearance/callsign phrases
in context first and review their cuts; do not split individual digits or borrow
another speaker. Register the dialogue in the corresponding bilingual script.
The legacy voice check accepts complete phrase recipes, so adding an airport
does not require a second set of whole-sentence recordings.

`node ops/check-radio-phrases.mjs` verifies coverage, speaker/text consistency,
durations and all source/audio hashes. It runs before normal tests/builds;
`game/tests/radio-phrases.test.mjs` covers PCM, cache lifetime, failure, playback
continuity and replay metadata. Keep original source files and historical hashed
assets while open sessions or fallback recipes still reference them.

## Manual review rounds

The self-hosted authoring tool lives at `flight.awsdev.renorzr.top/radio-review/`;
see [manual review and production](RADIO-MANUAL-REVIEW.md). It keeps immutable
source identities and exact 24 kHz PCM cut ranges in local SQLite. Approved
records are frozen in `ops/assets/radio-reviewed/round-1.json` and materialized
by `ops/import-reviewed-radio-phrases.mjs snapshot.json --apply`. Each cut keeps
its actor, role, explicit intonation and review provenance. New identities retain
the reviewed performance without replacing an existing shared donor. Source
identity, complete text, whole callsigns, approval checks and exact PCM hashes
are checked before any catalogue change; identical re-imports are a no-op.

The first round accepted 23 takes (77 exact cuts). Their recipes and matching
complete cold fallbacks are integrated in source. All other recipes and existing
shared phrase assets retain their earlier identities. The three rejected takes (Xiaoshan E pilot holding, G pilot cruise-climb
readback and J controller arrival briefing) were replaced after a second
approved review: `round-2.json` adds eight cuts, for 85 reviewed cuts across
26 transmissions. Their ordinary source and complete cold fallback both use
the accepted replacement; the rejected source is retained only as provenance.

`ops/prepare-radio-retakes.py` generates only those three replacement candidates
with the established actors and the free Fish profile, retaining their clean
sources and model/request fingerprints. The replacements were reviewed separately at `/radio-review/retakes/`;
approval records and exact cuts are preserved in the round snapshots.
Neither generation nor saving a draft automatically approves a take. `ops/compile-radio-phrase-fallbacks.mjs --only '<JSON clip-key array>'`
limits fallback regeneration to the changed recipes.

For the pinned Mandarin touchdown and departure cuts, materialize `radio/pilots`,
`radio/phrases` and `radio/runway-phrases` first. From the repository root run
`node ops/qa/run.mjs run -- python3 ops/build-radio-phrases.py --recut`.
This reads the original MP3s by hash, even though the current voice manifest
points to assembled MP3s. It updates the affected recipes, fallbacks, legacy
aliases and locked Cloudline delta. The regular extraction pass gives the
same pinned cuts precedence over cached phrases and automatic alignment.
The cuts preserve Xiaoxiao's 接地 and the E, H and J tower voices' 保持 in
`airline-departure-climb-0`. E and H also keep the onset of 爬 in the
second phrase. Check the YJ1106 joins in all five voices after recutting.
The auditioned WAVs were generated with FFmpeg 7.0.2 and NumPy 1.26.4.

## Cloudline radio readings

The fictional operator is 云际 / Cloudline. Keep the script and `text` as
display data, including punctuation, number words and leading zeroes. In a
recording request, `spokenText` describes pronunciation and `input` is its
synthesizer spelling. For example, the captions 云际三二零 and Cloudline three
two zero correspond to 云际三两洞 and Cloudline TREE TOO ZE-RO. The Edge input
uses “Cloudline tree too zero” to avoid spelling capital letters or reading
punctuation. These fields never supply translations. Historical performances,
aircraft names and flight-deck warnings have separate scripts.

The rules in [radio-pronunciation.mjs](../ops/lib/radio-pronunciation.mjs)
follow [MH/T 4014—2026, chapter 6](https://app.caac.gov.cn/PHONE/XXGK_17/XXGK/BZGF/HYBZ/202608/P020260821554932514198.pdf)
and [ICAO Annex 10, Volume II, chapter 5, §§5.2.1.3–4](https://www.icao.int/Meetings/anconf12/Document%20Archive/AN10_V2_cons%5B1%5D.pdf#page=59).

| Context | Mandarin | English |
| --- | --- | --- |
| Digits 0–9, table 2 | 洞 幺 两 三 四 五 六 拐 八 九 | ZE-RO WUN TOO TREE FOW-er FIFE SIX SEV-en AIT NIN-er |
| Flight suffix 017A, table 28 | 洞幺拐Alpha | ZE-RO WUN SEV-en Alpha |
| Runway 07L, table 13 | 洞拐左 | ZE-RO SEV-en LEFT |
| Taxiway J12, table 19 and §6.1.1.2 | Juliett幺两 | Juliett WUN TOO |
| Waypoint P23 / JN213, table 22 | PEE两三 / Juliett November两幺三 | Papa TOO TREE / Juliett November TOO WUN TREE |
| Frequency 130.000 / 122.750 MHz, table 12 | 幺三洞 / 幺两两点拐五 | WUN TREE ZE-RO DAY-SEE-MAL ZE-RO / WUN TOO TOO DAY-SEE-MAL SEV-en FIFE |
| Standard metric level 10,100 m, table 4 | 幺洞幺 | WUN ZE-RO TOU-SAND WUN HUN-dred METERS |
| FL120, table 5 | 高度层幺两洞 | FLIGHT LEVEL WUN TOO ZE-RO |
| Non-standard altitude 7,000 m, table 6 | 拐千米 | SEV-en TOU-SAND METERS |

Use `readRadio(kind,value,language)` for ambiguous identifiers. Spell letters
with the radiotelephony alphabet (table 19 uses Alpha for ICAO Alfa).
Runway L/C/R mean left/center/right. A pronounceable five-letter waypoint such
as EKIVI is one word. Keep ILS and model designations out of spelling mode.
Use `frequency` for the table 12 examples and `channel` for ICAO VHF channel
designators. The latter use six digits unless both final digits are zero,
when four suffice. English altitudes use whole thousands and hundreds where
applicable. The circuit report at 1,250 feet uses individual digits. The
airline cruise clearance at 33,000 feet specifies FL330. Flight levels below
FL100 use feet in this pack. Circuit legs and flap detents keep their context.

### Producing and verifying the recordings

Use a detached, materialized radio workspace and one active QA batch. The
recording tools need edge-tts, the existing free Fish profile, FFmpeg and
Mutagen. No live credentials or generation are required for playback.

1. Use `node ops/cloudline-plan.mjs "$PILOT_QA_RUN_DIR/jobs.json"` and set
   `PILOT_RUNWAY_RADIO_PLAN` to that file. Run
   `python3 ops/generate-runway-radio.py --cloudline`. The mapping retains
   phrase IDs, separately keyed by actor, role, text, reading and intonation.
   Emergency reports include three complete signal groups in the same voice.
2. Audit the complete takes with the actual spoken prompt, inspecting unmatched
   identifiers and durations. Use a filtered request list and `--retry-plain`
   for a retake. Do not carry an earlier approval over to changed bytes.
3. Run `python3 ops/encode-cloudline.py "$PILOT_QA_RUN_DIR"`, then
   `node ops/compile-cloudline.mjs "$PILOT_QA_RUN_DIR"`. The encoder caches
   by ordered PCM hashes and gap. Retain the exact ASR results by phrase ID
   in the runway approval and Hong Kong audio lock, using the staged
   `hk-assets.json` as the list of localized files.
4. Run `python3 ops/generate-failure-audio.py --cloudline` and
   `python3 ops/build-failure-mixes.py --changed-sources-only` for this
   dialogue-only change. The failure scene uses the entire controller
   callsign WAV. Use a full remix if editing timing or processing.
5. Run `node ops/lock-cloudline.mjs "$PILOT_QA_RUN_DIR"`. Check runtime PCM joins
   and fallback audio with `node --test game/tests/radio-phrases.test.mjs`.
   Check the radio, runway, pilot voice and failure manifests with their
   corresponding `ops/check-*` tools.

For the workbench release, `authoring/cloudline/` contains new audio objects
by SHA-256. The asset store checks these objects locally and fetches unchanged
files from the immutable `baseSha256` pack. The new pack hash controls published
URLs. Uploading or sealing public OSS packs is a separate publication step.

### Historical radio

The historical generators use `history_reading` in `ops/radio_pronunciation.py`.
The event list identifies the exact spans passed to `readRadio`. Numbered engines,
crew conversation, PA, independent rescue dispatch and narrative text retain the original delivery. Keep
`text` as the original caption, `spokenText` as the radio reading and
`synthesisText` as the rendition sent to the voice engine before acting cues.
A change of spelling in the pronunciation table can leave the synthesis input
unchanged, for example in the English Cathay calls.

| Flight | Radio fields | Additional media |
| --- | --- | --- |
| US1549 | Cactus 1549 | Opening, Hudson alternatives, controller excerpts in failure mixes |
| AF447 | None | Seven archival intercom lines excluded from gameplay and replay |
| QF32 | Qantas 32, 20C | Search call and controller excerpts |
| 3U8633 | Sichuan 8633, 02R | Both mentions in the Chengdu call, failure scene and two incapacitation montages |
| CX780 | Cathay 780, 07L | Fire service calls in controlled, hot and fire stop outcomes |

After preparing the pinned assets, run recording tools inside an active QA batch.
Use the approved cast and both languages for `generate-us1549-radio.py`. The
QF32, Sichuan and CX780 generators default to both languages. CX780 also renders
the three stop mixes. Keep the stage cache inside the batch.

1. Run `python3 ops/generate-failure-audio.py --history` after the US1549 and QF32
   takes. Check the measured callsign and sentence boundaries. Run
   `python3 ops/generate-history-opening.py` after the excerpts, then
   `python3 ops/build-failure-mixes.py --changed-sources-only`.
2. If the US1549 tower or closing line changes, rebuild both water outcomes
   with `python3 ops/generate-rescue-audio.py`. For a changed Sichuan failure
   call, render both `ops/build-sichuan-failure.py` and
   `ops/build-sichuan-incapacitation.py`.
3. Run `node ops/lock-cloudline.mjs --history` to seed changed radio objects.
   Track CX780 audio directly under `public/assets/history/cx780/speech`.
4. Run `node ops/check-history-pronunciation.mjs` for queue and recording
   fixtures alongside the per-flight media checks. Review real playback for
   repeated words and clipped callsigns before release.

## Training flights

The lesson ID selects a fixed YJ number in `missions/flight-identity.js`.
The three stages use 9101–9106, 9201–9206 and 9301–9306. An optional
challenge uses its parent's number and its own score key. The actual flight
and replay carry `trainingFlight`. They have no scheduled route or wake suffix.

For a training transmission, replace the whole legacy callsign slot with the
company name, a leading pair and a trailing pair. For example, YJ9202 uses
云际 / 九两 / 洞两 or Cloudline / NIN-er TOO / ZE-RO TOO. The final pair uses a
closing take only when it ends a readback. The normal gaps still separate
the body from the callsign. Inside the callsign the gaps are 12 ms in Mandarin
and 16 ms in English. The joined PCM frame count includes both kinds of gaps.
The recorded version includes their order and the content hashes.

Taxi starts with the Daxing taxi clearance. Handling, energy management and
autopilot use the short exchange in `training-exercise.json`. Other lessons
keep their existing dialogue. The accident prelude schedules the same tower
groups and a separately cast field confirmation over the existing sound bed.

To extend the training bank, use the standard cast and dependencies. Record
continuing takes with following words so the speaker keeps the sentence open.
The trimmer rejects uncertain pauses. Check the result before locking the delta.
For retakes, pass a plan containing only the affected requests through
`PILOT_RUNWAY_RADIO_PLAN` with `--repair-failed`. Keep the full plan for compilation.

```sh
mkdir -p game/qa/flight
node ops/flight-voice-plan.mjs game/qa/flight/training.json --training
python3 ops/generate-runway-radio.py --training
node ops/compile-flight-voices.mjs --training
node ops/lock-cloudline.mjs game/qa/flight --flight
```

## Scheduled flights

The append-only rows in `game/src/missions/flight-numbers.json` list the two
airport IDs, outbound and inbound four-digit allocations and region. The
published bands are 11 (mainland China), 12 (mainland to Hong Kong), 21 (other
intra-Asia), 31 (transpacific), and 41 (US domestic). The menu and the flight
snapshot derive both YJ and YJI from this table. Keep progress keyed by mission.

A scheduled transmission uses the operator, the first two digits, the last
two digits and the instruction. Keep the original word order for readbacks,
distress signals and station names. An instruction can contain several
existing phrases, including a runway. Only the last pair has separate
continuing and ending takes. The first pilot call to each unit attaches
HEAVY or SUPER directly to the continuing pair when applicable. Failed calls
leave the contact available. Generic accident scenes use the selected tower
and the original field-zh or field-en officer. The officer's lead, operator,
two pairs and confirmation form a separate five-part recipe.

`flight-recipe.js` stores signed seam lengths in 24 kHz frames. An overlap
uses a linear crossfade. A positive length adds silence. Both reference
performances of 1101 use a 240-frame overlap after the operator. Between
pairs the Chinese sample adds 240 frames and the English sample overlaps
144 frames. Chinese pairs starting with 幺 use a 360-frame overlap to
preserve the vowel transition. Before the instruction the gaps are 2,160
and 1,680 frames respectively. All samples retain their original rate.

The joined frame count sets both the caption duration and the media clock.
The recipe version, language, actor, role, seams and ordered WAV digests
identify the recording. Replay respects delayed onset and skips failed
lines. The WAV cache shares pending requests and retains the original LRU
limits. A failed fetch or invalid WAV gets one reload, with a 3.5 second
limit per attempt. A second failure reports the path, notifies the player
and skips the affected transmission. Incident mixes retain the other voices
and suppress the missing event's caption. Previously released pack URLs stay
immutable.

### Rebuilding the scheduled bank

`ops/assets/flight-cuts.json` maps actor, role and label to the source
flight digits, SHA-256 of the original take, inclusive start frame and
exclusive end frame. The optional `natural` flag preserves the quiet boundary
in the reference take. Source WAVs live under `authoring/cloudline`. Review
new boundaries in context, including both intonations. The plan derives just
the five prefixes and 48 suffix pairs currently used by the allocation table.

```sh
mkdir -p game/qa/flight
node ops/flight-voice-plan.mjs game/qa/flight/plan.json
node ops/compile-flight-voices.mjs
node ops/lock-cloudline.mjs game/qa/flight --flight
node ops/check-flight-voices.mjs
```

The current bank needs no synthesis. When adding a new recording without a
donor, run `PILOT_RUNWAY_RADIO_PLAN=game/qa/flight/plan.json python3 ops/generate-runway-radio.py --flight`
after planning. The generator ignores source cuts and existing identities.
The compiler's `--verify-all` option recuts every donor. Run the lock step
immediately after compiling so it can consume the produced and retired paths.
Run the flight identity, radio phrase and incident audio tests against the
materialized shared instructions.

### Release size

Counts include distinct scheduled WAV paths and their dedicated backup
shards. Reused training instructions, other accident sounds, authoring
sources and old published versions are outside both totals.

| Format | Paths at `8b1fb11b` | Bytes at `8b1fb11b` | New paths | New bytes |
| --- | ---: | ---: | ---: | ---: |
| WAV | 2,334 | 183,271,730 | 1,182 | 45,271,938 |
| FLAC | 236 | 164,258,194 | 0 | 0 |
| Total | 2,570 | 347,529,924 | 1,182 | 45,271,938 |
