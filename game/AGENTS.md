# Game maintenance guide

Keep this file limited to durable working rules and user preferences. Product
behavior, tuning values and completed work belong in code, tests and the documents
linked below, rather than a chronological list of requests.

## Working and publishing

- Treat this as the formal game; do not label gameplay a prototype or demo.
- Run the application and relevant browser checks yourself when the environment
  supports them. Keep QA captures and logs in the ignored `qa/` directory.
- Use `https://flight.awsdev.renorzr.top` for user-facing review links. The existing
  Caddy route uses the dedicated static service on port 18082. Workbench maps
  the recipe's publication path into its own versioned release directory and
  atomically switches the hosted entry; do not manually publish into the primary
  checkout's `public/`. Follow the [repository asset rules](../AGENTS.md)
  when creating, updating or releasing media.
  This local site is the project preview: update it for requested fixes and do not
  create additional preview domains unless explicitly requested. Loopback URLs
  are for internal checks. Preserve services already running for the user.
- Commit, push or deploy to GitHub when requested. A completed release's approval
  is not standing authorization for later releases. Production uses
  `https://yunji.renorzr.top` on OSS. Authorized pushes to `main` run the automated
  tests/build and publish OSS plus GitHub Pages; retain project-prefix support.
- For static updates, publish required assets before atomically replacing the
  entry HTML. Retain historical hashed bundles used by already-open sessions,
  except when the user explicitly retires a page and its dedicated assets.

## Where to find the details

All paths below are relative to this file.

- [README](../README.md) and [Chinese README](../README.zh-CN.md): product overview,
  controls and supported scenarios.
- [PHYSICS](../PHYSICS.md): state conventions, dynamics, mission assessment and
  model limitations. Use `src/sim/`, `src/missions/` and their tests for exact rules.
- [Development](../docs/DEVELOPMENT.md): architecture, setup, browser checks,
  radio generation and deployment. Commands are defined in [package.json](package.json).
- [Assets](../ASSETS.md), [third-party notices](../THIRD_PARTY_NOTICES.md),
  [airport data notes](src/airports/data/README.md) and individual airport/city
  notes: provenance, licensing, native resolution and rebuilding.
- [Aircraft notes](src/aircraft/ASSET.md) and [FCU layout](src/views/fcu-layout.json):
  authored model and shared cockpit layout geometry.
- [Aircraft foundation](../docs/AIRCRAFT-FOUNDATION.md): versioned definitions,
  shared runtime, system adapters, model authoring and compatibility rules.
- Camera/presentation behavior: `src/views/`; radio cast, timing and effects:
  `src/comms/`; persistent scenery caches: `src/airports/`. Read the relevant
  implementation and regression tests before changing those behaviors.
- Reusable radio phrases and authoring: [Radio phrases](../docs/RADIO-PHRASES.md).

## Lasting user preferences

- Keep touch flight and replay usable in both orientations. Rotation releases held
  controls and preserves progress, camera, thrust and pause state. Keep the
  selected photographic cockpit, original animated aircraft and established
  engine-sound character during unrelated work.
- Keep controls consistent across keyboard, pointer and touch. Spring-centred
  controls release input; they must not automatically level the physical aircraft.
- Focus loss releases held controls and acceleration. When the page becomes
  hidden, pause live flight and its presentations, silence flight audio and
  release the screen wake lock. Require confirmation before resuming. Preserve
  standalone replay controls and the existing manual pause/mute behavior.
- Maintain the established cockpit style: readable labels, translucent floating
  controls and functional instruments. Use shared layout geometry rather than
  independently adjusting artwork and live controls. Selected visual references
  govern visual implementation when the user supplies them.
- Prioritize believable scenery over exact architectural reproduction. Original
  programmatic models and plausible, stable estimates for missing height/colour
  data are acceptable; distinguish estimates from verified source attributes.
- Use self-hosted scenery and imagery. Do not introduce Esri or live external map
  services. Preserve source registration, airport geometry and attribution.
- Keep Chinese/English UI and recorded radio aligned. Radio delivery should be
  natural, restrained and brisk. Use the approved cast and VHF treatment documented
  in Assets and implemented in `src/comms/`, with separate clean safety callouts.
- Use shared recorded phrases for routine radio. Keep callsigns whole, preserve
  continuing/ending intonation, and review new phrase boundaries before reuse.
- Pilot speech is dry in cockpit view and uses live VHF in exterior views;
  controllers always use VHF. View changes must not restart an active recording.
  Use unfiltered pilot sources rather than trying to undo baked radio filtering.
- Keep one pilot per flight and choose controllers independently per airport;
  origin and destination may share a controller, but neither matches the pilot.
- Historical recreations use fixed captain and first-officer casting for each
  scenario, inspired by the real crew. Retain those roles across retries and
  language changes; ordinary missions keep their own voice selection rules.
- Match route dialogue to the actual clearance: short terminal transfers do not
  request a long-haul cruise level, and a climb clearance does not mean cruise
  altitude has been reached. Keep captions and audio aligned.
- Transition dialogue keeps normal playback speed. Let it finish, with subtitles,
  under black when it outlasts the camera; do not hurry it to fit the animation.

## Engineering guardrails

- Normal flight and ground motion must remain force-integrated. Guidance,
  cameras, visual motion and scripted radio cannot assign motion to satisfy an
  objective, repair failures or manufacture successful assessment evidence.
  Explicit labelled skips and presentation transitions have separate state rules.
- Keep physical state, selected controls and actual system capability distinct.
  Preserve failures, assessment history and speaker identities across the relevant
  retries/transitions; do not reset unrelated player records.
- Keep rendering, contact and terrain awareness consistent with their shared
  source geometry. Render LOD is not a substitute for collision/obstacle data.
  Airport data activation belongs to the accepted world, not a late async result.
- Optimize scenery with shared models, spatial LOD and versioned caches while
  retaining established coverage and prepared model reuse. Storage denial or
  interrupted loads must not prevent normal play or accept incomplete caches.
- Preserve authored aircraft UVs, animation joints and contact anchors when
  changing batching or geometry. Keep camera/aircraft presentation independent
  of simulation and assessment clocks.
- Route runtime assets through `src/urls.js`. Both production hosting bases
  use pinned OSS packs and content-addressed media. Workbench serves local
  copies. Stage new assets and update their locks before handing off a Ticket.
  Preserve the hosting adapter's build outputs and tests when changing packaging.
- Never ship missing speech lines or silently substitute speakers. Publish audio,
  measured durations and content/version identities together. Fish credentials
  default to the local plaintext `../.secrets/fish-audio.key` (Git-ignored, mode
  600); generation scripts read it through `../ops/fish_credentials.py`. Keep
  credentials outside tracked source, public assets, browser code, arguments,
  logs and media.
- From the repository root, run `npm --prefix game run assets:pull` to prepare
  a fresh checkout. Public runtime downloads allow anonymous access. Uncached
  private build inputs require ossutil read access. See the
  [asset storage guide](../docs/ASSET-STORAGE.md) for authoring and recovery.
  In linked Ticket and batch worktrees use the default checkout cache
  `.cache/local-deploy/` for both checks and deployment. Do not redirect
  `PILOT_ASSET_CACHE` into disposable QA runs or clean it between stages.
  Tests and builds can then run offline against the verified cache. Keep
  manifests, provenance, licenses and generation tools in Git. The installed
  pre-push hook publishes locked assets on authorized pushes to main.
  Never silently overwrite edited source data or rewrite existing asset versions.

## Verification

- Honor the selected regression scope. For targeted work use
  `npm --prefix game run test:impact -- --base <previous-result-commit> --list`
  first (use the local default branch for new work). Run without `--list` after
  checking the plan. If selection is broad or uncertain, choose registered
  files explicitly. See [testing](../docs/TESTING.md) for focused retries and
  resume. Do not use automatic full fallback for ordinary development.
- On failure rerun the affected case first. Keep a running matrix when unrelated
  documentation or a review link changes. Use full flight checks only when
  full regression is in scope. Hosted-site checks (`test:sites`) already build
  the project. Avoid duplicating the backend's build and hosting steps.
- Flight browser checks must use real keyboard/pointer controls, not debug setters
  that manufacture aircraft poses or completed results. Keep deterministic unit
  fixtures separate from end-to-end flight evidence.
- Check relevant languages and both orientations for UI work. Audio changes also
  need actual playback checks, and scenery work needs contact/cache checks.
- After publishing, verify the public HTML and referenced resources, not just a
  development URL. Record the checks actually run; do not pin test counts here.

## Maintaining this guide

- Replace superseded guidance instead of appending competing versions.
- Add only lasting preferences or constraints that help future work. Keep task
  status, one-off permissions, bug histories and implementation thresholds out.
- Put detailed behavior in its owning module, regression tests or topic document,
  and link to it here when needed. Do not duplicate those specifications.
