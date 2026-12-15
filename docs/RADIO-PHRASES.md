# Recorded radio phrases

Routine radio uses reusable phrase recordings in both languages and all five
approved Chinese voices. A recipe retains the exact dialogue text, speaker,
ordered phrase IDs, measured duration and a content fingerprint. Callsigns are
complete phrases; digits are not spliced individually. Continuing and sentence
ending intonation use different entries, and recordings are not shared between
pilot and controller roles. Emergency declarations, safety callouts and historical
performances retain their complete recordings.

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
Both caches live for the audio session and are released on disposal. Download or
format errors cannot produce partial speech: the player uses a complete fallback
for that entire transmission, without switching midway. For migrated recipes,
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
5. Run `node ops/lock-cloudline.mjs "$PILOT_QA_RUN_DIR"` and
   `node ops/build-cloudline-review.mjs`. The [audition page](../public/assets/cloudline-radio-review/index.html)
   pairs runtime PCM joins and exact fallback bytes. Check the radio, runway,
   pilot voice and failure manifests with their corresponding `ops/check-*` tools.

For the workbench release, `authoring/cloudline/` contains new audio objects
by SHA-256. The asset store checks these objects locally and fetches unchanged
files from the immutable `baseSha256` pack. The new pack hash controls published
URLs. Uploading or sealing public OSS packs is a separate publication step.
