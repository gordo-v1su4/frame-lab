# Beatsmaxxer rack benchmark

Use the local media picker on the benchmark page to load up to twelve clips. The full-rack preset matches the deck count to the chosen files, selects the resident GPU backend and estimates a suitable cache budget. Clearing local clips restores the eight bundled sources. The renderer and reports track each selected deck, including the last four.

## Two different rotation tests

- **Rack** rotates the program once per second. The three- and twelve-deck runs check coverage and bank selection independently of the music grid.
- **Beat** rotates through every deck on the measured beat map. Its fastest base interval is one beat. Straight, swing and dotted use whole beats, alternating 1⅓ and ⅔ beats, and 1½-beat steps respectively. All programmed changes are taken. Speed ramps are selected separately from MIDI note-ons with a deterministic 40% chance, two beats of motion and 120 ms of recovery.

The renderer scores source timestamps for every submitted deck and records the selected program, scheduled time, first submission, missing ticks, additional cut draws, memory and GPU timings. A second draw for an intervening cut does not replace a skipped 24 fps tick. The initial source at zero is a selection only. Subtract it when reporting changes.

## Latest saved desktop traces · December 13, 2026

These local 12-deck remap traces used beat rotation. Every submitted draw matched its target. All four traces recorded zero skipped ticks and zero missed, late or unready selections. The final column measures the longest delay from a scheduled change to queue submission.

| Groove | Duration | Regular ticks | Extra draws | Changes | Worst delay |
| --- | ---: | ---: | ---: | ---: | ---: |
| Straight | 30 s | 720 | 35 | 62 | 18.72 ms |
| Swing | 30 s | 720 | 34 | 62 | 17.75 ms |
| Dotted | 30 s | 720 | 36 | 41 | 19.59 ms |
| Dotted | 120 s | 2,880 | 101 | 166 | 18.74 ms |

These are individual desktop observations. The paired runs below used separate recordings. The hosted Results table contains the curated reference set.

## Local comparison

Use the checkout of Beatsmaxxer containing the twelve-shot manifest and prepared 96 fps media. Run its Vite app and the Frame Lab benchmark locally. Keep each test in the foreground on the GPU desktop. Run the applications' playback checks serially.

```powershell
$env:RACK_GROOVES='1'
bun scripts/verify-rack.mjs $beatsmaxxerSvelte $benchmarkUrl
```

Use `RACK_CASE=12-remap-beat-dotted` with `RACK_SECONDS=120` for the longer comparison. Without those overrides the driver records three 30-second traces. Without `RACK_GROOVES` it checks independent rotation and a cuts workload. The driver opens Chrome, chooses local files, clicks controls and verifies the adapter, foreground state and all twelve hashes. It keeps the trace in `benchmark-results/` and writes the trace name, rack counts, per-deck summaries and screenshots in `.scratch/rack/` or `.scratch/rack-120/`.

For a single command, set `FRAME_LAB_ROOT` to this checkout, `FRAME_LAB_URL` to the benchmark page and `DEV_URL` to Beatsmaxxer. Run `bun run verify:frame-lab` from the Beatsmaxxer root. This starts both drivers sequentially, compares the runs, then writes an interactive `report.html` with the source and delay for each change under the Beatsmaxxer `svelte/.artifacts/music-video/qa/paired/` directory. Set `RACK_SECONDS=120` for the two-minute dotted run.

To score existing recordings separately from the Beatsmaxxer `svelte` directory, supply `DEV_URL`, `FRAME_LAB_ROOT` and `FRAME_LAB_COMPARE=1` to `bun scripts/verify-perform-grooves.mjs`. For the 120-second test set `TEST_GROOVE=DOT` and the same duration. The application driver uses the editor's Live Pulse workflow and checks the actual WebGPU command buffers against Frame Lab's recorded source schedules. Frame Lab keeps its own pulse shader workload. The editor uses its actual Live Stage inserts. The comparison covers song time, cut selection and source accuracy. The two GPU workloads and window refresh rates can differ.

On December 13 the 12-deck straight, swing and dotted 30-second runs returned 756, 757 and 744 correct draws. All 2,160 regular ticks and 165 changes were present. The three-deck control returned 720 of 720 on replay. Its two earlier attempts had one and eight missing ticks. Keep callback gap data in the reports and check several consecutive runs when changing the timing path.

The first 120-second dotted run recorded all 2,880 regular ticks, 100 intervening draws, and 166 changes with a worst cut of 18.97 ms. The matching 720p Perform run also covered every regular tick and change. It submitted 3,582 program draws including its music-driven inserts. The separate score in the application checkout verified all 42,984 deck observations against the recorded schedules, 34,560 preview draws and 3,582 program copies. The worst in-app cut reached the queue in 19.94 ms. These timings end at queue submission and exclude display scanout.

After moving the shared output shader into Beatsmaxxer's normal GPU warmup, the paired run began from a fresh Chrome session. Frame Lab recorded 2,977 correct draws and a worst cut of 18.86 ms. Beatsmaxxer recorded 3,560 draws and a worst cut of 19.61 ms. Both returned 2,880 regular ticks and 166 changes. All 1,201 monitored musical hits reached the editor's effects within a 24 fps frame.
