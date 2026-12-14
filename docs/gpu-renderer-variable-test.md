# GPU texture-bank renderer variable test

The Results view contains four slots: baseline, immediates only, shared texture bindings only, and both. Each has separate feature fields, measured timing/cut data, and a JSON evidence link. An empty slot says **Not run**. Historical reports without these fields say **Not recorded**; they are not retroactively treated as baseline measurements.

Use **Set up** or **Repeat**, then Play. The setup restores the best recorded eight-deck GPU-bank cut workload's media, seed, trigger and musical settings, selects the versioned `pulse-v1` effect, and sets a 30-second preview duration. All four configurations use the same color/pulse arithmetic and fixed parameters. Only parameter transport and texture binding type vary. The original texture blit remains a separate workload and has no per-frame uniform parameters to optimize.

The historical winner supplies configuration, not current fingerprints. The new Off/Off baseline supplies authoritative media/analysis hashes; the other cells require those hashes and matching workload settings, browser, output canvas, memory budget, duration and seed. Incomplete or invalid runs do not fill the matrix. They remain in history and retain their original evidence.

## Variables

- **Immediates:** when enabled, a 16-byte immediate block supplies the dynamic effect values. When disabled, each deck has its own uniform buffer, written before command submission. PGM reuses the selected deck's values. Reports record the actual uniform writes/bytes and immediate update counts. Unsupported immediate APIs stop the test.
- **Shared bindings:** when enabled, resident RGBA GPU texture views occupy an `externalTexture` binding and use the corresponding WGSL sampling operation. The ordinary `texture_2d` path is used when disabled. The binding is probed before preload and validation errors invalidate the run. There is no HTML-video decoder fallback in this experiment.

The GPU-bank presenter already uses one shader pipeline. Consequently this test measures binding/sampling behavior, not the reduction of duplicate video/owned-texture effect pipelines in Beatsmaxxer. This is a controlled representative effect, not an imported copy of the full Beatsmaxxer rack. Beatsmaxxer's own GPU differential test separately checks its real effect shaders.

## Evidence

Saved JSON contains `fxWorkload`, `fxImmediates`, `fxSharedBindings`, `fxExperimentReference`, and `gpuRenderer` counters, pipeline initialization time and validation errors. The results table includes both switches, CPU render encoding p95, main-loop stalls over 100 ms, and the worst per-deck freeze seconds, alongside cut latency, missed cuts and unique source FPS. CSV/JSON exports and reload controls retain these fields.

CPU encoding time includes JavaScript command encoding and submission; it is not GPU execution time. Browser timer precision and compilation caches affect small differences. Cut p95 is the worst per-deck percentile, not pooled latency or physical scanout. Application frame memory excludes driver allocations. Thirty-second previews are exploratory; use repeated matching trials and longer soaks before claiming a performance winner or absence of intermittent stalls.

Changing shader arithmetic, parameter layout or workload semantics requires a new workload version. Future experiment parameters must enter report provenance and comparison identity so they cannot overwrite or silently merge old setups.

## Local preview results, 2026-10-21

Windows, Codex @Browser, NVIDIA Blackwell adapter; eight 720p decks, 30-second previews, reference settings from the saved Mix-onsets/straight winner. All four runs completed with matching current media/analysis hashes and zero GPU validation errors.

| Configuration | On-time cuts | Cut p95 | Render CPU p95 | Missed cuts | Loop stalls >100ms | Worst-deck freeze time |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Baseline | 86.1% | 19.2 ms | 0.200 ms | 0 | 0 | 0 s |
| Immediates only | 83.2% | 18.7 ms | 0.100 ms | 0 | 0 | 0 s |
| Shared bindings only | 84.2% | 18.2 ms | 0.200 ms | 0 | 0 | 0 s |
| Both | 83.2% | 19.3 ms | 0.200 ms | 0 | 0 | 0 s |

Immediates replaced 14,456 baseline uniform writes with 16,254 immediate updates and zero uniform writes. Shared-only had 14,448 uniform writes. The combined run also had zero uniform writes. Small frame-count differences and single short trials prevent a general speed claim; the combined configuration did not demonstrate a speed win.

Evidence under `benchmark-results/`:

- Baseline: `1792604717278-c11a53bd-b0fa-4b0f-b8dc-ea6f39d5d710.json`
- Immediates: `1792604768481-c1bf7d2d-0ae9-4334-8378-63fa3c86e806.json`
- Shared bindings: `1792604908024-04b28b5d-9d8e-41a0-a023-655cd71ea88b.json`
- Both: `1792604960993-8e5b729b-078f-414d-ae47-cb008b457b22.json`

An earlier shared-only run (`1792604841170-bedb177d-c246-4195-af06-02b8ff187b5c.json`) overlapped a separate build. It was repeated without that activity; the matrix uses the later run. The original report remains in history.
