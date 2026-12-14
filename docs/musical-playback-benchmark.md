# Musical multi-deck comparison

## Set up a repeatable run

On the public site, select a **Play Redline** card to start a 30-second run. **Playback lab → Redline presets** has 15 setups. The three Pulse examples and the two-minute dotted preset use seed 42, MIDI speed ramps, beat rotation and Pulse color with both renderer variables off. The public project supplies ten original videos. Two load by default. Increasing the deck count increases GPU memory use.

The twelve-deck desktop traces used different 96 fps clips. The earlier eight-deck reference set used prepared fixtures available via `bun run benchmark`. Applying their settings to public videos creates a new comparison. **Change media** also accepts 1–12 local MP4s and your own audio. Enter the BPM for your track. Local audio uses energy changes and a beat grid.

**Save** stores settings, including the effect workload and both renderer switches, in this browser. Media stays separate. Open [Swing pulse](https://frame-lab-gamma.vercel.app/benchmark?example=swing-pulse) to inspect a preset before pressing Play.

Keep the tab visible. Repeat with the same seed, clips, audio, deck count, resolution, memory budget and duration. Change one setting per comparison.

## Listen to a trigger source

Under **Trigger source**, select a MIDI part and press **Preview MIDI**. The preview skips the opening silence and plays the recorded note pitches and timing with a short synthesized tone. Redline contains note starts and velocities only. The preview uses the volume slider and leaves the song and video silent. Change sources while listening to compare parts. **Preview hits** plays analyzed accents as clicks. Stop the preview or press Play to start a normal run.

The coral **Trigger** light marks the selected input before density or ramp selection. The mint **Cut** light marks a change of program deck. Hold one deck to see triggers without switches, or choose beat rotation to compare the accents with the regular cuts.

## What moves, and when

| Control | Effect |
| --- | --- |
| Trigger source | Redline offers all MIDI stems or vocals, synth or bass alone. Compare mix, vocal, drum or combined stem onsets, vocal phrase starts, FFT bands and RMS peaks. |
| Pattern | Cuts-only lets each deck play continuously while the program switches. Stem repeats use eighth notes for vocals, sixteenths for synth and quarters for bass. Try a fixed subdivision or stutter count to isolate repeat timing. |
| Repeats and density | Fixed uses the pattern count. Energy mode varies from a single hit through repeats and ratchets. Lower density to thin the trigger stream. |
| Earlier pattern / audio tests | Compare forward and backward steps, seeded slice jumps, mixed bars, onset bursts, surprise seeks and 32nd or 64th note stress tests. |
| Program view | Hold one deck to inspect its source. Switch on triggers to follow the musical events. Rotate every second to check rack coverage, or rotate every beat to isolate groove timing. |
| Time remapping | The speed profile replaces the cut pattern. Compare normal, quarter and third speed with fast ramps and Smash. The soundtrack keeps its original speed. |

### Compare the same cut across grooves

Choose **Rotate every beat · follow groove**. Straight advances one beat per cut. Swing alternates 1⅓ and ⅔ beats. Dotted advances 1½ beats. Varied cycles through those three feels in six-beat blocks. With 120 BPM, the first change falls at 500 ms, about 667 ms or 750 ms respectively. The scheduler follows the measured song grid when beat lengths vary.

The opening selection at zero starts playback. Count changes after that point. An extra draw can land a cut between 24 fps ticks. Check skipped ticks separately, even if the total draw count exceeds 720 in 30 seconds. Submission times exclude display scanout.

See [recorded rack runs](beatsmaxxer-rack.md) and [the four GPU variable combinations](gpu-renderer-variable-test.md).

## Earlier experiments

Current startup: `bun run benchmark`, then open `/benchmark`. Included media is prepared. Sections below retain experiment history; excerpt/preparation instructions apply to earlier runs. Use the [current README](../README.md) for the public workflow.
The preparation script reads Beatmaxxer media without modifying it. Eight 12-second H264 clips have visible deck/frame identifiers; 720p and 1080p versions use GOP48 at the source cadence. Upscaled variants are explicitly labeled in the manifest. This is a controlled media experiment, not original-file throughput.

The audio is the existing 180-second `track-excerpt.mp3`, preferred by `prep/scripts/analyze-track.mjs`. The PowerShell prep wrapper derives it from the full-song WAV. The locked grid and excerpt both report 180 seconds; hashes are recorded for reproducibility. The historical analysis does not contain an input hash, so the association is supported by prep provenance and duration, not cryptographic historical proof. Soaks loop the excerpt and its timestamps together.

## Candidates and provenance

- **Beatmaxxer pool:** copied `VideoPool.ts` from the local Beatmaxxer checkout. The pool retains prepare/prewarm/commit, skip-overlapping-seeks, free-running media, and controlled-generation synchronization. Only store lookup is replaced with direct deck IDs, the timeline type is narrowed to consumed fields, and iterator helpers become `Array.from`. This preserves the 0.5-second drift check and 0.35-second correction threshold; it is deliberately not tuned to pass a stricter benchmark.
- **Mediabunny:** existing RemappedFrameSource with a total 256 MiB estimated owned-image cache budget divided among decks. Decoder samples close promptly; one additional pending VideoFrame per deck is held only until the next common presentation opportunity. No unbounded frame collection.
- **libmedia 1.3.1:** pinned package, real load/play/forward/backward-seek capability probe. Its UMD chunks are served locally; codec resources use the version-pinned upstream distribution. It is excluded from scored comparisons until the presented pixels, PTS, and actual decoder path can be associated reliably. Loading a software module alone does not prove software decoding was selected. LGPL-3.0-or-later requires integration review before production redistribution.
- **Resident GPU bank (added after user clarification):** decode entire clips with Mediabunny during preload, upload each frame once to an owned GPUTexture, dispose all decoder inputs before starting music. Runtime only selects texture bindings. No runtime seek, upload, or silent cache-miss fallback. The memory selector defaults to a 12 GiB cap for this explicit resident experiment; the original 256 MiB option remains available and preflight rejects clips that cannot fit. Eight 720p clips consumed 7.67 GiB in the first run on the local 32 GiB RTX 5090. This is a deliberate memory tradeoff, not a claim that 256 MiB cached decode equals full residency. GPU allocations exclude driver bookkeeping and presentation surfaces.

The common musical controller uses copied Beatmaxxer TimeSampler reducer/random/types and groove functions. One local correction is documented: boundary advancement must call `nextGrooveBeat`, not add a straight interval after the first swung/dotted boundary. Unit tests establish 2:1 swing and dotted eighths. The upstream repository remains unchanged. 32nd/64th patterns are explicit benchmark extensions beyond its 0.25-beat minimum.

## Measurement contract

One AudioContext output clock drives every deck. The event trace is seeded and saved verbatim. Adapters receive the same 250 ms future events, excluding surprise events; current adapters do not speculatively seek their active source. They retain their ordinary stream/pool preparation. PGM samples a selected deck texture again, not another decoder.

Both scored adapters pass through a common rAF WebGPU submission boundary. HTML callbacks supply mediaTime and snapshot the corresponding video; WebCodecs supplies decoded frame PTS. One pending frame per deck is replaced/closed, checked again at presentation, and copied into its owned GPU texture. This adds a common frame upload and does not promise zero-copy. Video surfaces, ImageBitmap allocations, and driver memory are not fully observable.

First correct frame latency includes startup/prewarm. Cut deadlines include misses in the denominator. FPS counts unique source timestamps, separately from presentation updates. Intentional stutters are not unexpected freezes. Rejected candidate frames are not automatically a stale frame displayed. Physical scanout and speaker delay require external instrumentation; these measurements use browser output-clock estimates.

Default gate: 99% on time within one measured display interval, no superseded candidate committed, and no source error exceeding one source frame plus a display interval for more than 100 ms. The 100 ms duration makes “sustained” explicit. Stress patterns are reported separately.

## Running and saving

Preview runs are 30 or 60 seconds. Scored runs are 120 seconds. The suite rotates the three scored candidates over 1/4/6/8 decks for three seeds; it takes about 72 minutes plus preload. Keep the tab visible. Hiding it cancels the suite and invalidates the current run. Pause also invalidates a scored run; Reset cancels it. Results are written to local `benchmark-results/` and can be downloaded from the UI. The standard suite and long soaks have not yet been completed; the saved one-minute previews must not be described as those results.

To isolate the user's switching concern: select `straight` with `Switch decks on beats` for deck-switch-only playback. Select `Hold deck 1` with `mixed` to watch source-time changes without program deck switching. `programCuts` records whether the selected deck was ready at each program switch.

After the standard suite, run 1080p comparisons and 10-minute eight-deck soaks for finalists. If neither passes, use a separately labeled shorter-GOP preparation experiment. Do not pool different media encodings or revisions. `bun scripts/summarize-playback-benchmark.mjs` creates the readable results report.

Switch only for repeated material improvement: at least 25% lower p95 plus one display interval absolute gain, or eight passing decks versus six. Startup/stability regressions disqualify the change. Otherwise retain the established Beatmaxxer path.

## Accepted MIDI / GPU checkpoint (2026-09-12)

The user accepted the eight-deck resident GPU method after watching Redline vocal, synth and bass MIDI drive stutters. Prepare that dataset with `bun scripts/prepare-redline-midi.mjs`. It copies the unchanged Redline mix and parses each MIDI file's tempo map. `midi-stems` maps decks cyclically to vocals (four eighth-note plays), synth (four sixteenth-note plays), and bass (four quarter-note plays). Note-ons start bursts exactly; notes inside an active burst coalesce. Audio continues normally. MIDI export-relative alignment is not a measured acoustic calibration.

The one-minute preview completed with zero missed cuts and worst-deck p95 around 19.2 ms, but only 83.7–89.1% within one measured display interval. This is a useful accepted interaction checkpoint, not proof of the full comparison acceptance criteria or a production migration decision. Code type-checks and 29 web tests pass. Raw runs are in `benchmark-results/`.

Next experiment: separate cuts/timing from continuous speed remapping; pre-render four selected clips with 4x interpolation and compare normal speed, quarter speed, and smooth speed ramps. Keep original media and this checkpoint available. Interpolation render speed, artifacts, memory, and playback timing must be measured separately.

## Cuts, analyzed triggers, and 24 fps time remapping

Checkpoint `50856e9` preserves the accepted MIDI experiment and is pushed to the existing branch. The new Mode selector separates **Cuts & Timing** from **Time Remapping**.

The Trigger source selector offers the accepted MIDI track, FFT-derived spectral-flux onsets from the mix or vocal stem, separate vocal/synth/bass onsets, vocal activity rising edges, and smoothed RMS peaks. Run `uv run scripts/analyze-redline-triggers.py` to regenerate `redline-analysis.json`. Analysis runs offline against hashed audio. RMS here is relative amplitude, not perceptual LUFS. Vocal activity comes from the isolated vocal stem's amplitude gate, not speech recognition. A MIDI tempo map supplies subdivisions, while selected audio features supply trigger times. Bursts finish before another trigger can replace them. `cuts-only` keeps decks moving continuously and switches the program image on triggers.

Time Remapping retains one source-time function per deck and presents at 24 fps opportunities on the display loop. The extra frames are stored data, not a request to play at 96 fps. Normal, quarter-speed, third-speed, fast smooth ramp and smash profiles are available. The fast ramp is 0.5x -> 2x -> 0.5x over two beats; its source-position function is the analytic integral of speed, so it remains continuous across speed changes. The smash profile holds quarter-speed for 12 beats, jumps to 4x for one beat, then normal for three beats, also without a position discontinuity. Ramps are now triggered independently per deck: the saved seed selects 40% of eligible analyzed/MIDI events, active ramps finish before another can start, and normal playback fills the gaps. The selected trigger stream also switches the program across all eight decks. Time Remapping defaults to switching, just like Cuts & Timing. A continuous cycle is used only when no trigger stream exists. Music speed remains unchanged. Hold any individual deck to inspect motion.

Four selected clips (decks 1, 4, 6, 8) use RIFE v4.6 via the portable [rife-ncnn-vulkan 20221029 release](https://github.com/nihui/rife-ncnn-vulkan/releases/tag/20221029). This is a practical measured first candidate, not a claim of the best model or fastest implementation. `bun scripts/prepare-interpolated-clips.mjs` expects the portable executable under `.scratch/rife/` or `RIFE_EXE` pointing to it. Model directory `rife-v4.6` must be beside the executable. It reads original authorized source files, scales to 720p, renders four frames per source frame, detects scene cuts (FFmpeg scene >0.3) and holds the preceding image instead of interpolating across detected boundaries. It burns identifiers after interpolation and encodes 96fps H264. Original clips remain unchanged. The last three interpolated frames intentionally hold the final original frame. The manifest records input hashes, engine hash, counts, timing and detected boundaries. Full output decoding was verified.

Measured interpolation: 19.6–32.8 seconds per clip; 22.4–36.3 seconds including extraction/encoding. Frame bank allocations are proportional to actual clip frame counts within the selected total cap. The first 30-second slow-ramp preview used 20,216,217,600 bytes (18.83 GiB) of textures, loaded in 6.41 seconds, had zero cache misses and no sustained source error. Interpolated decks delivered 23.6–23.8 unique fps while originals averaged 14.2 during that slow sweep. This trace predates the requested faster two-beat ramp, so do not merge its scores with the new profile. Driver memory is additional. Tests cover continuous speed integration, abrupt speed changes, MIDI timing and analyzed vocal timing. The live HUD distinguishes 24fps output from 96fps stored media. Physical 24fps cadence on a 60Hz display still has alternating display intervals.

These are preview results. The full comparison suite and production integration remain separate work; Beatmaxxer has not been modified.

The first ramp preview intentionally held deck 1 for inspection; the user corrected this: switching must continue across all clips while random ramps affect their motion. Schema 10 restores switching by default and records independent per-deck trigger selection. Earlier schema 8/9 held-deck traces are diagnostics, not the final interaction.

Final schema-10 browser preview: 30 seconds, analyzed vocal/synth/bass onsets, eight switching decks, independently seeded 0.5x–2x ramps. All eight decks appeared in program output (98 recorded selections). Four interpolated decks each delivered 24.0 unique fps; original decks delivered 20.4–21.9. No cache misses or sustained source-time errors; preload 6.29 seconds. The full formal comparison remains unrun.

The user confirmed **independent ramps** after discussing shared-program alternatives. Keep each deck's own speed envelope and preserve cut timing. The live PGM speed readout reports the actual analytic source-time rate (NORMAL versus RAMP); each deck also shows its rate. The small moving marker is a source-time guide, not an optical-flow measurement. It helps diagnose nearly static footage, but sustained subject/camera movement is still needed to judge perceptual ramp quality. In the schema-10 seed-42 run, 30 of 98 program selections landed on active ramps; lower visible coverage is a consequence of independent ramps, not a missing speed function.
