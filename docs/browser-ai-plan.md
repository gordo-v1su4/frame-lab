# Proposed Browser AI benchmark plan

Status: planning only, October 15, 2026.

The [canonical plan in Linear](https://linear.app/v1su4/document/proposed-browser-ai-benchmark-plan-ee201ee6ee19) contains the experiment design, source evidence, measurement contract, acceptance gates and open decisions. This local overview is a navigation aid and copyable checklist; future spec changes belong in Linear.

Evaluate useful browser-local clip captions, tags and semantic search in Frame Lab before considering adoption in Beatsmaxxer or project-stack-structure. This plan authorizes no implementation, installs, model downloads, GPU benchmarks, deployment, automation or Beatsmaxxer changes.

## Fit with Frame Lab

The active app is the TypeScript playback-strategy benchmark described in [CONTEXT](../CONTEXT.md) and [ADR-0009](adr/0009-playback-strategy-benchmark.md). Browser AI is a proposed scope extension; agree and record that change before implementation. Keep existing playback controls, prepared media analysis and the original demo. Follow the evidence gates in the [evaluation roadmap](evaluation-roadmap.md).

## Proposed sequence

Frame Lab is a public testing site: visitors should understand what each experiment measures and where its performance landed. Reorganize the web front around distinct subjects before adding AI results. The canonical plan includes the full page outline and parameter matrix.

| Proposed section | What it tests or communicates |
| --- | --- |
| Overview | Experiment directory, status and dated findings. |
| Video playback | Existing GPU/WebGPU video loading, cuts, seeks, speed, strategies and capacity. |
| Browser AI | Separate clip captions/tags, semantic search and AI during playback experiments. |
| GPU kernels | Individual compute-operation correctness and timings, separate from model results. |
| Later investigations | Proposed depth/segmentation, music analysis and browser RIFE research. |
| Methods and results | Device/version details, reproducible reports and downloadable evidence. |

Every experiment explains its question, control, models/strategies, parameters, method, results and limitations. Mark unmeasured work as proposed. Exact routes and navigation remain open.

Start with Liquid's ONNX VLM candidate; select one smaller supported VLM and one compact CLIP/SigLIP-family image/text embedding export during inventory. Exact alternates, browser compatibility and licenses remain to verify. Sweep sample density, input size/tiling, prompts, generation limits, supported quantization, backend and concurrency; search adds aggregation, similarity and index cost. Playback adds deck count, codec/resolution, cache budgets, cut/seek/speed patterns and effects. Avoid a full combination of every setting.

1. Inventory the current lab; select exact model/runtime revisions, devices, licensed fixtures and a smaller fallback; agree quality and performance budgets.
2. Establish local clip captions/tags from deterministic sampled frames against human annotations. Score hallucinations, missed labels, repeatability and per-frame/per-clip latency. Frame captions do not establish temporal video understanding.
3. Compare compact image/text embeddings with caption/tag search using held-out queries, relevance scores and indexing/storage costs.
4. Measure playback/effects without AI, sampling only, analysis before playback and concurrent inference. Compare frame-time p50/p95/p99, dropped frames, cut/seek response, stalls and throughput. Workers do not eliminate GPU contention.
5. Compare selected relevant kernels only after correctness checks with equivalent shapes, types and tolerances. Separate GPU timestamps, when supported, from wall-clock and end-to-end costs.
6. Consider cached depth/segmentation maps and task-specific audio models later. Kernels do not detect beats or song sections. Browser RIFE is low-priority research; retain CUDA prep.

## Evidence boundaries

- The [Hugging Face kernel release](https://huggingface.co/blog/webgpu-kernels) reports operation-level GPU timings; it supplies no Frame Lab or whole-model speedup. Raw kernels are a separate experiment from Transformers.js/ONNX Runtime Web.
- [Liquid LFM2.5-VL-450M-ONNX](https://huggingface.co/LiquidAI/LFM2.5-VL-450M-ONNX) is a candidate. The card's v4+ Transformers.js recipe still requires pinned-version compatibility validation. The remembered earlier Liquid selection remains unconfirmed by current repo evidence.
- First use normally downloads model assets. Cached local/offline use requires retaining all needed assets. The planned local path needs no automatic clip upload. Review exact model licenses before adoption.

## Measurement and acceptance

Separate cold download, cached initialization and warm inference. Record actual transferred/cached bytes, component dtype, model/runtime revisions, device/browser details, fixture hashes, sampling/preprocessing, first result and steady-state costs. Preserve repeated raw runs, variance and explicit unsupported/failure categories in reproducible JSON/CSV exports.

Do not report browser GPU VRAM as measured when unavailable; label proxies. Validate cache eviction/clearing, offline reload, failure/cancel/retry, disposal and device recovery. Derived-data persistence needs an explicit decision; local media stays transient. Quality, relevance, latency, download/storage and playback-regression budgets are **TBD**, to agree before implementation. No speedups are claimed.

## Copyable to-do checklist

- [ ] Agree scope, budgets and target devices; record the scope ADR.
- [ ] Plan site navigation and a shared experiment-page outline that separates playback, Browser AI and kernel results.
- [ ] Pin models/runtimes, review licenses/features and choose a smaller fallback.
- [ ] Freeze a small permission-cleared fixture set, annotations, timestamps, prompts and held-out queries.
- [ ] Specify reproducible reports, timing boundaries, cache states and failure categories.
- [ ] After separate implementation authorization, establish and review clip captions/tags.
- [ ] Compare embeddings/search with caption/tag retrieval.
- [ ] Measure sampling and concurrent inference against paired playback/effects controls.
- [ ] Compare relevant kernels with verified outputs and declared tolerances.
- [ ] Validate offline/cache behavior, cancellation, recovery and local-data privacy.
- [ ] Review evidence before optional depth/audio/RIFE work or any downstream adoption.

Short to-do entry: Plan Frame Lab Browser AI benchmarks for local clip captions/tags, semantic search and playback contention; agree fixtures, models and budgets before implementation.
