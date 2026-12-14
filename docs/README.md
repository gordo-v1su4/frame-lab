# Documentation index

## Current playback guide

- [Patterns, triggers, grooves and program cuts](musical-playback-benchmark.md)
- [12-deck rack setup, recorded timings and paired tests](beatsmaxxer-rack.md)
- [GPU renderer controls and the four-way comparison](gpu-renderer-variable-test.md)

## Background and research

Start with the root README, current CONTEXT and ADR-0009. They describe the active Frame Lab benchmark. The evaluation roadmap includes future WebAssembly and cross-hardware research.

Earlier compiled-core decisions, original demo instructions and dated measurements are preserved for provenance. They are not requirements for the public benchmark or universal performance claims. Research notes are dated discovery, not proof of peer-app tests. The agent and workflow documents describe maintainer conventions, not visitor setup.

- [Frame Lab - current context](../CONTEXT.md)
- [Archived Rust spike (V1S-73)](../core/archive/rust-spike/README.md)
- [Timesampler oracle fixtures](../core/fixtures/README.md)
- [Remap engine (compiled core)](../core/README.md)
- [Timesampler (Zig spike)](../core/zig/README.md)
- [WebCodecs-only on the hot path](adr/0001-webcodecs-only-hot-path.md)
- [v0 demo scope](adr/0002-v0-demo-scope.md)
- [WASM worker owns remap and clock tick](adr/0003-wasm-worker-boundary.md)
- [Spike harness before web shell](adr/0004-spike-then-ui.md)
- [v0 fixture media under prep/fixtures](adr/0005-v0-fixture-media.md)
- [Beatsmaxxer benchmarks feel, not architecture](adr/0006-beatsmaxxer-benchmark-not-target.md)
- [Linear for issues; GitHub for code](adr/0007-linear-issue-tracker.md)
- [Zig wins compiled-core spike (Rust archived)](adr/0008-zig-compiled-core.md)
- [ADR-0009: Playback strategies are the current benchmark scope](adr/0009-playback-strategy-benchmark.md)
- [Hands-off automation](agents/automation.md)
- [Agent continuity — zig-swap](agents/continuity.md)
- [Domain Docs](agents/domain.md)
- [Issue tracker: Linear](agents/issue-tracker.md)
- [Triage Labels](agents/triage-labels.md)
- [Beatmaxxer follow-up — September 13, 2026](beatmaxxer-follow-up.md)
- [Playback and WebAssembly research roadmap](evaluation-roadmap.md)
- [Proposed Browser AI benchmark plan](browser-ai-plan.md) — planning only; canonical spec in Linear.
- [Multi-video technique scan, October 2026](multi-video-techniques-2026-10.md)
- [Standalone Frame Lab implementation plan](frame-lab-plan.md)
- [Frame Lab standalone validation](frame-lab-validation.md)
- [Musical multi-deck comparison](musical-playback-benchmark.md)
- [Musical playback results](musical-playback-results.md)
- [Native VJ playback: capabilities and boundaries](native-vj-boundaries.md)
- [New VJ playback leads outside the existing peer survey](new-vj-peer-evidence.md)
- [Playback strategy: evidence and comparison plan](playback-strategy-research.md)
- [Reddit browser video discovery (2026-09-12)](reddit-browser-discovery.md)
- [Bounded image reuse: first local measurement](seek-benchmark.md)
- [V1S-80: Time Shaper vertical slice](v0-demo.md)
- [Handoff — Zig / performant video stack (new repo seed)](../HANDOFF-ZIG-VIDEO-STACK.md)
- [v0 fixture media](../prep/fixtures/test-media/README.md)
- [Prep lane](../prep/README.md)
- [Frame Lab](../README.md)
- [Frame Lab web application](../web/README.md)
- [Workflow: Agent automation loop (Linear → implement → PR → Done)](../workflows/agent-automation-loop.md)
