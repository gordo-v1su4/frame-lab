import {hosted,saveBrowserResult} from "./result-storage";
import { publicProject, publicClips } from "./redline";
import { examples } from "./examples";
import { audition, HitCursor, noteName, sourceHits, type Hit } from "./trigger-preview";
import { inspectLocalVideos, fingerprint, localAudioGrid } from "./local-media";
import { RackCoverage, rotationTimes, suiteCounts, MAX_LOCAL_DECKS } from "./rack";
import { outputTime } from "./output-time";
import {
  buildSchedule,
  beatAt,
  targetAt,
  strongOnsets,
  patterns,
  type Grid,
  type Pattern,
  type Cut,
  envelopeAt,
  programTimeline,
} from "./schedule";
import {
  makeAdapter,
  type Backend,
  type Clip,
  type DeckAdapter,
  type Observation,
} from "./adapters";
import { DeckPresenter } from "./presenter";
import { FrameScore, percentile } from "./scoring";
import { estimatedResidentBytes, GpuBankDeck } from "./gpu-bank";
const el = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const select = (id: string) => el<HTMLSelectElement>(id);
const status = el("status"),
  live = el("live"),
  reports = el("reports");
const play = el<HTMLButtonElement>("play"),
  pause = el<HTMLButtonElement>("pause");
const LEGACY_ONLY = " Only with Trigger source = Earlier pattern / audio tests.";
/** Hover help for each pattern; shown on the option and on the closed select. */
const patternHelp: Partial<Record<Pattern, string>> = {
  "midi-stems": "Each trigger plays the same clip spot several times (4 by default, or by energy with Repeats). Vocals repeat on 1/8, synth on 1/16, bass on 1/4.",
  "cuts-only": "No cuts inside the decks: each deck plays straight through from a different start. Only the program view switches.",
  "audio-dense": "Cuts on every fairly strong mix onset (strength ≥ 0.45). Every 2nd cut starts a burst that rotates 2 / 4 / 8 repeats at 1/4, 1/8, 1/16." + LEGACY_ONLY,
  "audio-stutter4": "Cuts only on the strongest mix onsets (strength ≥ 0.65). Every 4th cut starts a 4-repeat stutter on 1/8 or 1/16 notes." + LEGACY_ONLY,
  mixed: "Rotates through 12 patterns, one per bar, with each deck at a different point in the cycle." + LEGACY_ONLY,
  straight: "One continuous play, no cuts." + LEGACY_ONLY,
  forward: "Steps forward through 8 slices of the clip on quarter notes." + LEGACY_ONLY,
  backward: "Steps backward through 8 slices of the clip on quarter notes." + LEGACY_ONLY,
  quarter: "Jumps to a random slice every quarter note." + LEGACY_ONLY + " With MIDI or analyzed triggers it sets the repeat step to 1/4.",
  eighth: "Jumps to a random slice every 1/8 note." + LEGACY_ONLY + " With MIDI or analyzed triggers it sets the repeat step to 1/8.",
  sixteenth: "Jumps to a random slice every 1/16 note." + LEGACY_ONLY + " With MIDI or analyzed triggers it sets the repeat step to 1/16.",
  stutter2: "Repeats the same slice twice on 1/8 notes. With MIDI or analyzed triggers: 2 repeats per trigger.",
  stutter4: "Repeats the same slice 4 times on 1/8 notes." + LEGACY_ONLY,
  stutter8: "Repeats the same slice 8 times on 1/16 notes. With MIDI or analyzed triggers: 8 repeats per trigger.",
  dotted: "Random slice jumps in a dotted-1/8 rhythm (long-short)." + LEGACY_ONLY,
  swing: "Random slice jumps with a 2:1 swing feel." + LEGACY_ONLY,
  surprise: "A random slice every 1/8 note, with no advance notice to the player: a seek stress test." + LEGACY_ONLY,
  "32nd": "Stress test: random jumps every 1/32 note, faster than most displays can show." + LEGACY_ONLY,
  "64th": "Stress test: random jumps every 1/64 note." + LEGACY_ONLY,
};
patterns
  .filter((p) => !p.startsWith("speed-"))
  .forEach((p) =>
    select("pattern").add(
      new Option(
        p === "midi-stems"
          ? "Four repeats · stem divisions"
          : p === "cuts-only"
            ? "Deck cuts only · continuous motion"
            : p,
        p,
      ),
    ),
  );
for (const option of select("pattern").options)
  option.title = patternHelp[option.value as Pattern] ?? "";
select("repeats").options[0].title = "Every trigger plays the pattern's repeat count.";
select("repeats").options[1].title =
  "Loudness picks the repeat shape: quietest hits play once, then double, triplet, 4 repeats, and the loudest 5% ratchet (repeats speed up).";
el("density").title =
  "Keeps only the loudest share of each stem's triggers; the quietest go first. Lower density also adds a rest after each burst. Applies when you press Play.";
const syncHelp = () => {
  for (const id of ["pattern", "repeats", "trigger", "groove"])
    select(id).title = select(id).selectedOptions[0]?.title || "";
};
document.addEventListener("change", (e) => {
  if ((e.target as Element).tagName === "SELECT") syncHelp();
});
syncHelp();
interface Manifest {
  clips: { id: number; variants: Record<string, Clip> }[];
  audio: { url: string; duration: number; sha256: string };
  grid: { url: string; sha256: string; provenance: string };
}
let manifest: Manifest, baseGrid: Grid, buffer: AudioBuffer;
const demoCount = () => hosted ? 10 : manifest.clips.length;
const availableCount = () => localClips.length || demoCount();
let demo: Awaited<ReturnType<typeof publicProject>> | undefined;
let pendingMedia: AbortController | undefined;
let downloaded: Clip[] = [];
let localClips: Clip[] = [],
  localAudio: AudioBuffer | null = null,
  localAudioHash = "";
let originalGrid: Grid,
  audioEvents: Grid & {
    sourceSha256: string;
    analysis: Record<string, unknown>;
  },
  analysisHash = "";
let midiEvents: Grid & {
    sourceUrl: string;
    sourceSha256: string;
    analysis: Record<string, unknown>;
  },
  midiHash = "",
  bufferUrl = "";
type AudioFeatures = {
  onsets: { time: number; strength: number }[];
  activity: { time: number; strength: number }[];
  loudness: { time: number; strength: number }[];
  envelope?: { intervalSeconds: number; values: number[] };
  bands?: Record<string, { time: number; strength: number }[]>;
};
let redlineAnalysis: Grid & {
    sourceSha256: string;
    analysis: Record<string, unknown>;
    features: Record<string, AudioFeatures>;
  },
  redlineHash = "";
let interpolated: { clips: { id: number; variant: Clip }[] } | null = null;
let lastPresentationSlot = -1,
  lastHudTime = -Infinity,
  lastSampleTime = 0;
let missedFrameLog:{prior:number;current:number;previousTime:number;time:number;displayMs:number;callbackAgeMs:number}[]=[];
const isRemap = () => select("mode").value === "remap";
// Every included-media run uses Redline, so switching trigger source never swaps the song.
const usesRedline = () => !localAudio;
function modeControls() {
  const remap = isRemap();
  el("speed-readout").hidden = !remap;
  el("speed-control").hidden = !remap;
  el("interpolation-control").hidden = !remap;
  select("pattern").parentElement!.hidden = remap;
  select("groove").parentElement!.hidden = remap && select("view").value!=="beat";
  el("repeats-control").hidden = remap;
  el("density-control").hidden = remap;
  el("mode-note").textContent = remap
    ? "Independent speed ramps. Audio continues at normal speed."
    : "Choose what triggers each cut and how the video repeats.";
}
select("view").addEventListener("change",modeControls);
select("mode").onchange = () => {
  if (isRemap()) {
    select("backend").value = "gpu-bank";
    select("budget").value = "24576";
    select("resolution").value = "720";
    if (localClips.length) select("interpolation").value = "original";
    select("view").value = "switch";
  } else {
    select("budget").value = "12288";
    select("view").value = "switch";
  }
  modeControls();
};
modeControls();
let coverage: RackCoverage;
let programTimes: number[] = [],
  programDecks: number[] | null = null;
let context: AudioContext,
  gain: GainNode,
  audio: AudioBufferSourceNode | null = null;
let adapters: DeckAdapter[] = [],
  presenter: DeckPresenter | null = null,
  scores: FrameScore[] = [],
  schedules: Cut[][] = [];
let clips: Clip[] = [],
  grid: Grid,
  playing = false,
  busy = false,
  epoch = 0,
  raf = 0,
  offset = 0,
  anchor = 0,
  end = 120;
let runId = 0,
  invalid: string[] = [],
  start = 0,
  readyMs = 0,
  firstMs: (number | null)[] = [],
  frameTimes: number[] = [],
  lastRaf = 0;
let fresh: (Observation | null)[] = [],
  held: ({ pts: number; generation: number } | null)[] = [];
let unique: number[] = [],
  updates: number[] = [],
  lastPts: number[] = [],
  freezeSeconds: number[] = [],
  firstFrameAt: number[] = [];
let badDriftSince: (number | null)[] = [],
  longestBadDrift: number[] = [],
  peakCacheBytes = 0;
let programCuts: {
    beat: number;
    scheduled: number;
    selectedAt: number;
    submitted: number;
    deck: number;
    ready: boolean;
    sourceError: number | null;
  }[] = [],
  lastProgramBeat = -1;
let settings: Record<string, unknown> = {},
  records: Record<string, unknown>[] = [];
let finishRun: (() => void) | null = null,
  suiteCancelled = false;
let outputHead=0;
// A synchronous resident adapter presents the exact requested sample.
// Asynchronous decoders still have to catch up to the audio clock on arrival.
let sampleTime:number|null=null;
const audioOutputTime = () => {
  const t=outputTime(context.getOutputTimestamp?.(),performance.now(),context.currentTime,context.outputLatency);
  outputHead=Math.max(t,outputHead);
  return outputHead;
};
const clock = () =>
  playing ? offset + Math.max(0, audioOutputTime() - anchor) : offset;
function controls(disabled: boolean) {
  if (disabled) stopPreview();
  for (const id of [
    "example", "preset",
    "backend",
    "fx-workload", "fx-immediates", "fx-shared-bindings",
    "count",
    "resolution",
    "pattern",
    "seed",
    "duration",
    "view",
    "budget",
    "groove",
    "density",
    "repeats",
    "mode",
    "trigger",
    "speed",
    "interpolation",
    "local-videos",
    "local-audio",
    "local-bpm",
    "use-fixtures",
    "rack-preset",
  ])
    el<HTMLInputElement>(id).disabled = disabled;
  select("trigger").disabled = disabled || !!localAudio;
  updatePreviewButton();
  if (hosted) select("resolution").disabled = select("interpolation").disabled = true;
}
async function init() {
  manifest = await (
    await fetch("/fixtures/test-media/benchmark/manifest.json")
  ).json();
  baseGrid = await (await fetch(manifest.grid.url)).json();
  originalGrid = baseGrid;
  const response = await fetch(
    "/fixtures/test-media/benchmark/audio-events.json",
  );
  if (!response.ok)
    throw new Error(
      "Run uv run scripts/analyze-benchmark-audio.py before the musical test",
    );
  const bytes = await response.arrayBuffer();
  audioEvents = JSON.parse(new TextDecoder().decode(bytes));
  analysisHash = Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
  )
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  if (audioEvents.sourceSha256 !== manifest.audio.sha256)
    throw new Error("Onset analysis does not match this audio file");
  if (
    !Number.isFinite(baseGrid.duration) ||
    baseGrid.duration <= 0 ||
    Math.abs(baseGrid.duration - manifest.audio.duration) > 0.1
  )
    throw new Error("Audio and grid durations disagree");
  const midiBytes = await (
    await fetch("/fixtures/test-media/benchmark/redline-midi.json")
  ).arrayBuffer();
  midiEvents = JSON.parse(new TextDecoder().decode(midiBytes));
  midiHash = Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", midiBytes)),
  )
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  const triggerBytes = await (
    await fetch("/fixtures/test-media/benchmark/redline-analysis.json")
  ).arrayBuffer();
  redlineAnalysis = JSON.parse(new TextDecoder().decode(triggerBytes));
  redlineHash = Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", triggerBytes)),
  )
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  if (redlineAnalysis.sourceSha256 !== midiEvents.sourceSha256)
    throw new Error("Redline analysis/audio mismatch");
  const interpolation = await fetch(
    "/fixtures/test-media/benchmark/interpolation-manifest.json",
  );
  if (interpolation.ok) interpolated = await interpolation.json();
  const notes = midiEvents.stems!.map((s) => `${s.name} ${s.notes.length}`).join(", ");
  const analyzed = Object.entries(redlineAnalysis.features)
    .map(([name, f]) => `${name} ${f.onsets.length}`)
    .join(", ");
  el("trigger-media").textContent =
    `Trigger data · MIDI notes: ${notes} · Analyzed onsets (librosa, isolated stems + mix): ${analyzed} · plus vocal phrase starts and loudness peaks.`;
  if (hosted) {
    select("count").value = "2";
    select("duration").value = "30";
    select("interpolation").value = "original";
    select("resolution").disabled = select("interpolation").disabled = true;
    el("demo-note").textContent = "15 presets in Playback lab · Previews use two of ten public Redline clips. The recorded twelve-deck trials used separate desktop footage.";
  }
  mediaStatus();
  updatePreviewButton();
  status.textContent = hosted ? "Ready. Play loads Redline from Beatsmaxxer. Choose a preset or customize the run." :
    "Ready. Play starts audible music and independent musical patterns.";
}
function selectedGrid(midiDriven: boolean, audioDriven: boolean): Grid {
  let selected: Grid = midiDriven
    ? midiEvents
    : audioDriven
      ? audioEvents
      : originalGrid;
  if (usesRedline()) {
    const signal = select("trigger").value;
    if (signal === "legacy" && !midiDriven)
      // Earlier seeded and onset patterns on Redline's beat grid and analyzed mix onsets.
      selected = {
        ...midiEvents,
        stems: undefined,
        triggerChannels: undefined,
        onsets: redlineAnalysis.features.mix.onsets,
      };
    else if (signal.startsWith("midi") || signal === "legacy")
      selected = {
        ...midiEvents,
        triggerChannels: midiEvents.stems!
          .filter((stem) => !signal.startsWith("midi-") || signal === "midi-" + stem.name)
          .map((stem) => ({
          name: stem.name,
          events: stem.notes.map((n) => {
            const envelope = redlineAnalysis.features[stem.name]?.envelope;
            // Velocity scaled by the stem's loudness at the note-on, so quiet passages rank lowest.
            const energy = envelope ? 0.25 + 0.75 * Math.min(1, envelopeAt(envelope, n.time)) : 1;
            return { time: n.time, strength: (n.velocity / 127) * energy, note: n.note };
          }),
        })),
      };
    else if (signal.startsWith("fft-")) {
      const bands = redlineAnalysis.features.mix.bands!;
      const names = signal === "fft-bands" ? ["low", "mid", "high"] : [signal.slice(4)];
      selected = {
        ...redlineAnalysis,
        triggerChannels: names.map((name) => ({
          name: "fft-" + name,
          events: bands[name].filter((e) => e.strength >= 0.45),
        })),
      };
    } else {
      const names =
        signal === "stem-onsets"
          ? ["vocals", "synth", "bass"]
          : [signal.startsWith("vocals") ? "vocals" : signal.startsWith("drums") ? "drums" : "mix"];
      const feature = signal.endsWith("activity")
        ? "activity"
        : signal.endsWith("loudness")
          ? "loudness"
          : "onsets";
      selected = {
        ...redlineAnalysis,
        triggerChannels: names.map((name) => ({
          name,
          events: redlineAnalysis.features[name][feature].filter(
            (e) =>
              feature === "activity" ||
              e.strength >= (feature === "loudness" ? 0.5 : 0.45),
          ),
        })),
      };
    }
  }
  if (localAudio)
    selected = localAudioGrid(
      localAudio,
      Number(el<HTMLInputElement>("local-bpm").value),
    );
  return selected;
}

const previewButton = el<HTMLButtonElement>("preview-trigger");
let preview: ReturnType<typeof audition> | undefined;
let previewRequest = 0;
let sourceCursor = new HitCursor([]);
let previousDeck = -1;
function lamp(id: string) {
  const node = el(id);
  let timeout = 0;
  const clear = () => { window.clearTimeout(timeout); node.classList.remove("active"); };
  return {
    clear,
    flash() {
      window.clearTimeout(timeout);
      node.classList.add("active");
      timeout = window.setTimeout(clear, 74);
    },
  };
}
const triggerLamp = lamp("trigger-light"), cutLamp = lamp("cut-light");
function showHit(hit: Hit) {
  triggerLamp.flash();
  if (preview) el("trigger-pitch").textContent = hit.note === undefined ? "Hit" : noteName(hit.note);
}
function updatePreviewButton() {
  const signal = select("trigger").value;
  const legacy = signal === "legacy" && select("pattern").value !== "midi-stems";
  previewButton.disabled = !redlineAnalysis || select("pattern").disabled || !!localAudio || legacy;
  previewButton.textContent = preview ? "■ Stop preview" :
    signal.startsWith("midi") || signal === "legacy" ? "▶ Preview MIDI" : "▶ Preview hits";
  previewButton.setAttribute("aria-pressed", String(!!preview));
  previewButton.parentElement!.hidden = !!localAudio || legacy;
}
function stopPreview() {
  previewRequest++;
  preview?.stop();
  preview = undefined;
  triggerLamp.clear();
  el("trigger-pitch").textContent = "";
  updatePreviewButton();
}
async function startPreview() {
  stopPreview();
  if (previewButton.disabled || playing || busy) return;
  const request = previewRequest;
  try {
    const hits = sourceHits(selectedGrid(select("pattern").value === "midi-stems", false));
    if (!hits.length) { el("trigger-pitch").textContent = "No hits"; return; }
    context ??= new AudioContext();
    await context.resume();
    if (request !== previewRequest) return;
    preview = audition(context, hits, Number(el<HTMLInputElement>("volume").value), showHit, stopPreview);
    updatePreviewButton();
  } catch (error) {
    stopPreview();
    status.textContent = "Cannot preview this source. " + String(error);
  }
}
previewButton.onclick = () => preview ? stopPreview() : void startPreview();
select("trigger").addEventListener("change", () => {
  if (preview) void startPreview();
  else updatePreviewButton();
});
select("pattern").addEventListener("change", stopPreview);
window.addEventListener("benchmark-leave-lab", stopPreview);
window.addEventListener("pagehide", stopPreview);
document.addEventListener("visibilitychange", () => { if (document.hidden) stopPreview(); });

function extendedGrid(seconds: number): Grid {
  const beats: number[] = [];
  const onsets: { time: number; strength: number }[] = [];
  for (
    let cycle = 0;
    cycle * buffer.duration < seconds + buffer.duration;
    cycle++
  ) {
    for (const beat of baseGrid.beats)
      if (beat < buffer.duration) beats.push(beat + cycle * buffer.duration);
    for (const onset of baseGrid.onsets ?? [])
      if (onset.time < buffer.duration)
        onsets.push({ ...onset, time: onset.time + cycle * buffer.duration });
  }
  const stems = baseGrid.stems?.map((stem) => ({
    ...stem,
    notes: Array.from(
      { length: Math.ceil(seconds / buffer.duration) + 1 },
      (_, cycle) =>
        stem.notes
          .filter((n) => n.time < buffer.duration)
          .map((n) => ({ ...n, time: n.time + cycle * buffer.duration })),
    ).flat(),
  }));
  const triggerChannels = baseGrid.triggerChannels?.map((channel) => ({
    ...channel,
    events: Array.from(
      { length: Math.ceil(seconds / buffer.duration) + 1 },
      (_, cycle) =>
        channel.events
          .filter((e) => e.time < buffer.duration)
          .map((e) => ({ ...e, time: e.time + cycle * buffer.duration })),
    ).flat(),
  }));
  return {
    ...baseGrid,
    beats,
    onsets,
    stems,
    triggerChannels,
    duration: seconds,
  };
}
async function audioReady() {
  context ??= new AudioContext();
  await context.resume();
  if (!gain) {
    gain = context.createGain();
    gain.connect(context.destination);
  }
  gain.gain.value = Number(el<HTMLInputElement>("volume").value);
  if (localAudio) {
    buffer = localAudio;
    bufferUrl = "local";
    return;
  }
  const url = hosted && demo ? demo.song.path : usesRedline() ? midiEvents.sourceUrl : manifest.audio.url;
  if (!buffer || bufferUrl !== url) {
    const bytes = await (await fetch(url)).arrayBuffer();
    const hash = Array.from(
      new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    )
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    if (
      hash !== (usesRedline() ? midiEvents.sourceSha256 : manifest.audio.sha256)
    )
      throw new Error("Audio hash does not match event source");
    buffer = await context.decodeAudioData(bytes);
    bufferUrl = url;
  }
}
function startAudio() {
  audio = context.createBufferSource();
  audio.buffer = buffer;
  audio.loop = true;
  audio.connect(gain);
  outputHead=0;
  anchor = context.currentTime + 0.05;
  audio.start(anchor, offset % buffer.duration);
  captureState.audioStartedAt = Date.now() + 50;
  captureState.audioOffset = offset % buffer.duration;
  captureState.audioUrl = bufferUrl;
  playing = true;
  document.body.classList.add("lab-playing");
}
function stopAudio() {
  triggerLamp.clear();
  cutLamp.clear();
  if (audio) {
    audio.stop();
    audio.disconnect();
    audio = null;
  }
}
async function cleanup() {
  stopPreview();
  previousDeck = -1;
  pendingMedia?.abort();
  pendingMedia = undefined;
  playing = false;
  stopAudio();
  cancelAnimationFrame(raf);
  epoch++;
  const old = adapters;
  adapters = [];
  await Promise.allSettled(old.map((a) => a.dispose()));
  downloaded.forEach(c => URL.revokeObjectURL(c.url));
  downloaded = [];
  presenter?.dispose();
  presenter = null;
  fresh.forEach((o) => {
    if (o?.source instanceof VideoFrame) o.source.close();
  });
  fresh = [];
}
async function begin() {
  if (busy) return;
  if (adapters.length && offset > 0) {
    await context.resume();
    epoch++;
    startAudio();
    pause.disabled = false;
    play.disabled = true;
    raf = requestAnimationFrame(tick);
    return;
  }
  busy = true;
  controls(true);
  play.disabled = true;
  pause.disabled = true;
  status.textContent = "Loading and prewarming all decks…";
  const id = ++runId;
  try {
    await cleanup();
    if (id !== runId) return;
    if (hosted && (!localClips.length || !localAudio)) {
      context ??= new AudioContext();
      await context.resume();
      status.textContent = "Checking the public Redline project…";
      demo ??= await publicProject(midiEvents.sourceSha256);
      if (id !== runId) return;
    }
    await audioReady();
    if (id !== runId) return;
    const backend = select("backend").value as Backend;
    const fxEnabled = select('fx-workload').value === 'pulse-v1';
    const fxImmediates = select('fx-immediates').value === 'on';
    const fxSharedBindings = select('fx-shared-bindings').value === 'on';
    if ((fxEnabled || fxImmediates || fxSharedBindings) && backend !== 'gpu-bank')
      throw new Error('The GPU renderer variable test requires the GPU texture bank');
    if (!fxEnabled && (fxImmediates || fxSharedBindings))
      throw new Error('Select the controlled effect workload before enabling its renderer variables');
    if (backend === "libmedia" && (hosted || localClips.length))
      throw new Error(
        "libmedia local-file ingestion is not yet verified; choose a scored adapter or use included media for its capability probe.",
      );
    if (backend === "libmedia") {
      const { probeLibmedia } = await import("./libmedia-probe");
      const result = await probeLibmedia(
        manifest.clips[0].variants[select("resolution").value],
        el<HTMLDivElement>("libmedia-probe"),
      );
      await persist({ kind: "capability-gate", backend, ...result });
      throw new Error(`libmedia: ${result.reason}`);
    }
    if (isRemap() && backend !== "gpu-bank")
      throw new Error("Time remapping currently uses the resident GPU bank");
    lastPresentationSlot = -1;
    lastHudTime = -Infinity;
    lastSampleTime = 0;
    missedFrameLog=[];
    end = Number(select("duration").value);
    offset = 0;
    invalid = [];
    frameTimes = [];
    lastRaf = 0;
    const requested = Number(select("count").value);
    if (!Number.isInteger(requested) || requested < 1 || requested > MAX_LOCAL_DECKS ||
        requested > availableCount())
      throw new Error(
        "Choose no more decks than the number of selected videos",
      );
    if (localClips.length) clips = localClips.slice(0, requested);
    else if (hosted && demo) {
      pendingMedia = new AbortController();
      status.textContent = "Loading Redline clips…";
      const loaded = await publicClips(demo, requested, pendingMedia.signal, n => {
        if (id === runId) status.textContent = "Verified Redline clips · " + n + "/" + requested;
      });
      if (id !== runId) {
        loaded.forEach(c => URL.revokeObjectURL(c.url));
        return;
      }
      downloaded = clips = loaded;
    } else clips = manifest.clips.slice(0,requested).map(c => c.variants[select("resolution").value]);
    if (isRemap() && select("interpolation").value === "rife4") {
      if (localClips.length)
        throw new Error(
          "Included RIFE variants are unavailable for your local clips. Select Original frames.",
        );
      if (
        select("resolution").value !== "720" ||
        interpolated?.clips.length !== 4
      )
        throw new Error("Prepare all four 720p interpolation clips first");
      clips = clips.map(
        (clip, i) =>
          interpolated!.clips.find((c) => c.id === i + 1)?.variant ?? clip,
      );
    }
    if(restoredRun){
      const expected=restoredRun.clips?.map((c:any)=>c.sha256);
      if(expected&&JSON.stringify(expected)!==JSON.stringify(clips.map(c=>c.sha256)))throw Error('This saved run requires its original videos in the original order. Select the matching files before replaying.');
      const audioHash=localAudio?localAudioHash:usesRedline()?midiEvents.sourceSha256:manifest.audio.sha256;
      if(restoredRun.audioHash&&restoredRun.audioHash!==audioHash)throw Error('Select the original audio for this saved run. Its fingerprint does not match the current soundtrack.');
    }
    const audioDriven = select("pattern").value.startsWith("audio-"),
      dense = select("pattern").value === "audio-dense";
    const midiDriven = select("pattern").value === "midi-stems";
    baseGrid = selectedGrid(midiDriven, audioDriven);
    grid = extendedGrid(end);
    const seed = Number(el<HTMLInputElement>("seed").value) >>> 0;
    grid.variedGroove = select("groove").value === "varied";
    grid.groove = select("groove").value as Grid["groove"];
    grid.density = Number(el<HTMLInputElement>("density").value) / 100;
    grid.repeatStyle = select("repeats").value as Grid["repeatStyle"];
    programTimes = audioDriven
      ? strongOnsets(grid, dense).map((o) => o.time)
      : grid.beats;
    const action = (
      isRemap() ? select("speed").value : select("pattern").value
    ) as Pattern;
    schedules = buildSchedule(
      grid,
      clips.map((c) => c.duration),
      seed,
      end,
      action,
    );
    if (grid.triggerChannels) {
      // Program switches follow triggers the decks actually cut on, so density
      // thinning reaches the program view; raw triggers only for schedules
      // that do not tag trigger starts (cuts-only).
      const accepted = schedules.flatMap((events) =>
        events.filter((e) => e.triggerTime === e.at).map((e) => e.at),
      );
      const times = (
        accepted.length
          ? accepted
          : grid.triggerChannels.flatMap((channel) => channel.events.map((e) => e.time))
      ).sort((a, b) => a - b);
      programTimes = [];
      for (const time of times)
        if (
          time >= 0 &&
          (!programTimes.length || time - programTimes.at(-1)! >= 0.08)
        )
          programTimes.push(time);
    }
    if (midiDriven && !grid.triggerChannels) {
      const times = [
        ...new Set(
          schedules.flatMap((events) =>
            events.filter((e) => e.triggerTime === e.at).map((e) => e.at),
          ),
        ),
      ].sort((a, b) => a - b);
      programTimes = times.filter(
        (t, i) => i === 0 || t - times[i - 1] >= 0.08,
      );
    }
    // PGM never cuts into or out of a running effect: follow the triggering
    // deck once the burst on screen ends. Seeded bar patterns switch on bars.
    const timeline = programTimeline(grid, schedules);
    programDecks = timeline.length ? timeline.map((t) => t.deck) : null;
    if (timeline.length) programTimes = timeline.map((t) => t.at);
    else if (!audioDriven && !grid.triggerChannels)
      programTimes = grid.beats.filter((_, i) => i % 4 === 0);
    const rotation=select("view").value;
    if (rotation === "rack" || rotation==="beat") {
      programTimes = rotation==="rack"
        ? Array.from({ length: Math.ceil(end) }, (_, i) => i)
        : rotationTimes(grid,end);
      programDecks = null;
    }
    el("run-label").textContent = rotation==="beat"
      ? `1 BT · ${(grid.groove??"straight").toUpperCase()} · 100% CUTS`
      : rotation==="rack" ? "RACK · 1 SECOND" : "";
    coverage = new RackCoverage(clips.length);
    sourceCursor = new HitCursor(grid.triggerChannels ? sourceHits(grid) :
      programTimes.map(time => ({time, strength:1, source:"pattern"})));
    scores = clips.map(
      (c, i) => new FrameScore(schedules[i], c.duration, c.fps),
    );
    fresh = clips.map(() => null);
    held = clips.map(() => null) as never;
    unique = clips.map(() => 0);
    updates = clips.map(() => 0);
    lastPts = clips.map(() => -Infinity);
    freezeSeconds = clips.map(() => 0);
    firstFrameAt = clips.map(() => 0);
    firstMs = clips.map(() => null);
    badDriftSince = clips.map(() => null);
    longestBadDrift = clips.map(() => 0);
    peakCacheBytes = 0;
    programCuts = [];
    lastProgramBeat = -1;
    el("decks").replaceChildren(
      ...clips.map((_, i) => {
        const d = document.createElement("div");
        d.id = `deck-${i}`;
        d.textContent = `Deck ${i + 1} loading`;
        return d;
      }),
    );
    const currentPresenter = new DeckPresenter(el<HTMLCanvasElement>("screen"));
    presenter = currentPresenter;
    await currentPresenter.init(
      clips.length,
      clips[0].width,
      clips[0].height,
      clips,
      { enabled: fxEnabled, immediates: fxImmediates, sharedBindings: fxSharedBindings },
    );
    if (id !== runId) {
      currentPresenter.dispose();
      return;
    }
    start = performance.now();
    const totalBudget = Number(select("budget").value) * 2 ** 20;
    const residentSizes = clips.map(estimatedResidentBytes),
      residentTotal = residentSizes.reduce((a, b) => a + b, 0);
    if (backend === "gpu-bank" && residentTotal > totalBudget)
      throw new Error(`Resident frames require about ${(residentTotal / 2 ** 30).toFixed(2)} GiB. Choose a larger frame memory cap or fewer decks.`);
    adapters = clips.map((c, i) => {
      const receive = (o: Observation) => {
        if (id !== runId || !playing) return;
        const now = sampleTime ?? clock(),
          target = targetAt(schedules[i], now, c.duration);
        // Validate at the audio clock before allowing any texture replacement.
        const direct = o.pts - target.source,
          error =
            Math.abs(direct) > c.duration / 2
              ? direct - Math.sign(direct) * c.duration
              : direct;
        if (
          o.generation !== target.event.id ||
          error > 1 / 60 ||
          error < -o.duration - 1 / 60
        ) {
          scores[i].observe(now, o.generation, o.pts, o.duration);
          return;
        }
        const previous = fresh[i];
        if (previous?.source instanceof VideoFrame) previous.source.close();
        // Hold at most one frame per deck until the common presentation boundary.
        // Snapshot HTML video here too, so its pixels and rVFC mediaTime stay paired.
        const owned =
          "createView" in o.source
            ? o.source
            : o.source instanceof VideoFrame
              ? o.source.clone()
              : new VideoFrame(o.source, {
                  timestamp: Math.round(o.pts * 1e6),
                  duration: Math.round(o.duration * 1e6),
                });
        fresh[i] = { ...o, source: owned };
      };
      const budget = Math.floor(
        totalBudget *
          (backend === "gpu-bank"
            ? residentSizes[i] / residentTotal
            : 1 / clips.length),
      );
      return backend === "gpu-bank"
        ? new GpuBankDeck(c, presenter!.device, receive, budget, (n, total) => {
            el(`deck-${i}`).textContent =
              `Deck ${i + 1} · uploading ${n}/${total} GPU frames`;
            status.textContent =
              "Preloading GPU textures. Playback will perform no decoding or frame upload.";
          })
        : makeAdapter(
            backend,
            c,
            receive,
            (e) => {
              invalid.push(e);
              status.textContent = e;
            },
            budget,
          );
    });
    await Promise.all(adapters.map((a) => a.load()));
    if (id !== runId) return;
    readyMs = performance.now() - start;
    settings = {
      schemaVersion: 3,
      backend,
      count: clips.length,
      availableVideos: availableCount(),
      distinctVideos: new Set(clips.map(c => c.sha256)).size,
      resolution: localClips.length ? "custom" : select("resolution").value,
      seed,
      pattern: select("pattern").value,
      programView: select("view").value,
      duration: end,
      cacheBudgetBytes: 256 * 1024 * 1024,
      lookaheadMs: 250,
      clips,
      audioHash: manifest.audio.sha256,
      gridHash: manifest.grid.sha256,
      gridProvenance: manifest.grid.provenance,
      cacheCondition: records.some((r) => r.kind === "musical-run")
        ? "warm page; fresh adapters; browser/OS cache uncontrolled"
        : "fresh page; browser/OS cache uncontrolled",
      userAgent: navigator.userAgent,
      crossOriginIsolated,
      canvas: [1920, 1260],
      audioClock:
        "AudioContext.getOutputTimestamp projected to performance.now(), fallback currentTime minus outputLatency",
    };
    settings.cacheBudgetBytes = totalBudget;
    settings.residency =
      backend === "gpu-bank"
        ? "entire clips decoded/uploaded before music"
        : "on-demand";
    settings.schemaVersion = 6;
    settings.groove = select("groove").value;
    settings.triggerSource = audioDriven
      ? `audio onsets + ${dense ? "1/4, 1/8, 1/16" : "1/8, 1/16"} stutters · ${grid.variedGroove ? "varied groove" : "straight"}`
      : "seeded musical patterns";
    if (audioDriven) {
      settings.gridHash = analysisHash;
      settings.gridProvenance = audioEvents.analysis;
      settings.onsetThreshold = dense ? 0.45 : 0.65;
      settings.onsetRefractorySeconds = dense ? 0.08 : 0.12;
      settings.minimumOnsetHoldSeconds = 1 / 30;
    }
    if (midiDriven) {
      settings.schemaVersion = 7;
      settings.audioHash = midiEvents.sourceSha256;
      settings.gridHash = midiHash;
      settings.gridProvenance = midiEvents.analysis;
      settings.triggerSource =
        "Redline MIDI · vocals 1/8 · synth 1/16 · bass 1/4 · four-repeat stutters";
      settings.midiPolicy =
        "Note-on starts four plays; chord notes and note-ons inside active burst coalesce; full mix unchanged";
    }
    settings.schemaVersion = 10;
    settings.fxWorkload = fxEnabled ? 'pulse-v1' : 'none';
    settings.fxImmediates = fxImmediates;
    settings.fxSharedBindings = fxSharedBindings;
    settings.fxExperimentReference = restoredRun?.fxExperimentReference ?? restoredRun?.file ?? 'manual';
    settings.rampSelection =
      "Per-deck seeded 40% selection of eligible analyzed/MIDI triggers; no overlap; normal playback between ramps";
    settings.rampProfile =
      "speed-ramp: cosine 0.5x to 2x to 0.5x over two beats; speed-smash: quarter speed 12 beats, 4x one beat, normal three beats";
    settings.mode = select("mode").value;
    settings.action = action;
    settings.outputCadenceFps = isRemap() ? 24 : null;
    settings.interpolation = isRemap()
      ? select("interpolation").value
      : "original";
    if (usesRedline()) {
      settings.audioHash = midiEvents.sourceSha256;
      const midiGrid =
        select("trigger").value.startsWith("midi") ||
        (select("trigger").value === "legacy" && !audioDriven);
      settings.gridHash = midiGrid ? midiHash : redlineHash;
      settings.gridProvenance =
        midiGrid
          ? midiEvents.analysis
          : redlineAnalysis.analysis;
      settings.triggerSource = select("trigger").selectedOptions[0].textContent;
      settings.signal = select("trigger").value;
      settings.density = grid.density;
      settings.repeatStyle = grid.repeatStyle;
      settings.programRefractorySeconds = 0.08;
    }
    if (localAudio) {
      settings.audioHash = localAudioHash;
      settings.gridHash =
        "local-energy-v1-bpm-" + el<HTMLInputElement>("local-bpm").value;
      settings.gridProvenance =
        "Browser-local 20ms RMS energy-rise detection; manual BPM, zero beat offset. Not FFT or stem detection.";
      settings.triggerSource =
        baseGrid.triggerChannels?.[0]?.name === "manual-beat"
          ? "Manual beat grid (no energy onsets found)"
          : "Local audio energy onsets";
      settings.signal = "local-energy";
    }
    settings.mediaSource = localClips.length
      ? "browser-local files"
      : hosted ? "Beatsmaxxer public Redline" : "included fixtures";
    settings.clips = clips.map((c, i) => ({
      ...c,
      url: hosted && !localClips.length && demo ? demo.clips[i].path :
        c.url.startsWith("blob:") ? "local-video-" + (i + 1) : c.url,
    }));
    startAudio();
    status.textContent = `Playing ${clips.length} decks · ${backend}`;
    pause.disabled = false;
    raf = requestAnimationFrame(tick);
  } catch (e) {
    if (id !== runId) return;
    status.textContent = String(e);
    await cleanup();
    controls(false);
    play.disabled = false;
    finishRun?.();
    finishRun = null;
  } finally {
    if (id === runId) busy = false;
  }
}
function tick(now: number) {
  if (!playing) return;
  const time = clock();
  const hit = sourceCursor.advance(time);
  if (hit) showHit(hit);
  if (lastRaf) {
    const delta = (now - lastRaf) / 1000;
    frameTimes.push(delta);
  }
  lastRaf = now;
  if (time >= end) {
    void finish();
    return;
  }
  if (isRemap()) {
    const slot = Math.floor(time * 24);
    if(slot>lastPresentationSlot+1&&missedFrameLog.length<32){
      missedFrameLog.push({prior:lastPresentationSlot,current:slot,previousTime:lastSampleTime,time,
        displayMs:(frameTimes.at(-1)??0)*1000,callbackAgeMs:performance.now()-now});
    }
    lastSampleTime=time;
    // A cut is an additional presentation deadline. Trigger changes can
    // land after this tick's normal draw but before the next 24 fps frame.
    const nextCut=programTimes[lastProgramBeat+1]??Infinity;
    if (slot === lastPresentationSlot && time<nextCut) {
      raf = requestAnimationFrame(tick);
      return;
    }
    lastPresentationSlot = slot;
  }
  const updateHud = now - lastHudTime >= 250;
  const beat = beatAt(grid, time);
  let lo = 0,
    hi = programTimes.length - 1;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (programTimes[mid] <= time) lo = mid;
    else hi = mid - 1;
  }
  const beatIndex = lo,
    view = select("view").value,
    pgm =
      view === "fixed"
        ? 0
        : view.startsWith("deck-")
          ? Math.min(clips.length - 1, Number(view.slice(5)) - 1)
          : (programDecks?.[beatIndex] ?? beatIndex % clips.length);
  if (isRemap()) {
    const visible = targetAt(schedules[pgm], time, clips[pgm].duration);
    el("speed-text").textContent =
      `PGM deck ${pgm + 1} · ${visible.rate.toFixed(2)}× speed · ${visible.event.pattern === "speed-normal" ? "NORMAL" : "RAMP"} · 24 fps output`;
    el("motion-marker").style.left =
      `calc(${((visible.source % 2) / 2) * 100}% - 4px)`;
  }
  const correct: boolean[] = [];
  const tolerance = percentile(frameTimes.slice(-60), 0.5) ?? 1/60;
  sampleTime=time;
  for (let i = 0; i < adapters.length; i++) {
    const target = targetAt(schedules[i], time, clips[i].duration);
    const future = schedules[i].filter(
      (e) => e.at > time && e.at <= time + 0.25 && !e.surprise,
    );
    adapters[i].target({ ...target, time, playing: true, epoch }, future);
    adapters[i].poll?.();
    const frame = fresh[i];
    if (frame) {
      if (
        scores[i].observe(time, frame.generation, frame.pts, frame.duration)
      ) {
        presenter!.upload(i, frame.source);
        held[i] = { pts: frame.pts, generation: frame.generation };
        updates[i]++;
        if (frame.pts !== lastPts[i]) {
          unique[i]++;
          lastPts[i] = frame.pts;
        }
        firstFrameAt[i] = time;
        if (firstMs[i] === null) firstMs[i] = performance.now() - start;
      }
      if (frame.source instanceof VideoFrame) frame.source.close();
      fresh[i] = null;
    }
    if (
      time - firstFrameAt[i] > 0.25 &&
      !target.event.pattern.includes("stutter")
    )
      freezeSeconds[i] += frameTimes.at(-1) ?? 0;
    const h = held[i];
    correct[i] = false;
    if (h) {
      const direct = h.pts - target.source,
        drift = Math.min(
          Math.abs(direct),
          clips[i].duration - Math.abs(direct),
        );
      correct[i] = h.generation === target.event.id && drift <= 1 / clips[i].fps + 1 / 60;
      if (drift > 1 / clips[i].fps + tolerance) {
        badDriftSince[i] ??= time;
        longestBadDrift[i] = Math.max(
          longestBadDrift[i],
          time - badDriftSince[i]!,
        );
      } else badDriftSince[i] = null;
    }
    if (updateHud)
      el(`deck-${i}`).textContent =
        `${i === pgm ? "PGM · " : ""}Deck ${i + 1} · ${target.event.pattern} · ${target.rate.toFixed(2)}×\nTarget ${target.source.toFixed(3)} · shown ${held[i]?.pts.toFixed(3) ?? "—"}\nUnique ${(unique[i] / Math.max(0.1, time)).toFixed(1)} / ${isRemap() ? 24 : clips[i].fps} output fps · ${clips[i].fps} stored fps`;
  }
  sampleTime=null;
  presenter!.draw(pgm, beat);
  coverage.submit(pgm, held, correct, isRemap()?lastPresentationSlot:undefined);
  if (beatIndex > lastProgramBeat && time >= programTimes[beatIndex]) {
    const target = targetAt(schedules[pgm], time, clips[pgm].duration),
      h = held[pgm];
    const direct = h ? h.pts - target.source : null;
    const error =
      direct === null
        ? null
        : Math.min(Math.abs(direct), clips[pgm].duration - Math.abs(direct));
    programCuts.push({
        beat: beatIndex,
        scheduled: programTimes[beatIndex] ?? time,
        selectedAt: time,
        submitted: clock(),
        deck: pgm,
        ready: correct[pgm],
        sourceError: error,
      });
    lastProgramBeat = beatIndex;
    if (previousDeck !== -1 && previousDeck !== pgm) cutLamp.flash();
    previousDeck = pgm;
  }
  if (updateHud) {
    lastHudTime = now;
    peakCacheBytes = Math.max(
      peakCacheBytes,
      adapters.reduce(
        (sum, a) => sum + Number(a.stats().estimatedCacheBytes ?? 0),
        0,
      ),
    );
    const display =
      percentile(
        frameTimes.filter((t) => t < 0.1),
        0.5,
      ) ?? 1 / 60;
    el("beat").textContent =
      `${time.toFixed(1)} s · ${grid.bpm.toFixed(1)} BPM · beat ${((Math.max(0, beat) % 4) + 1).toFixed(1)} · ${settings.triggerSource}`;
    const bank = settings.backend === "gpu-bank";
    live.textContent =
      `Display loop ${(1 / display).toFixed(1)} Hz · ${bank ? "0 active decoders · resident GPU frames" : `${clips.length} active decoders`} · PGM reuses deck ${pgm + 1}\n` +
      scores
        .map((s, i) => {
          if (isRemap()) {
            // Bound live HUD work. The saved report still covers the full run.
            const recent=s.observations.slice(-48).map(o=>Math.abs(o.error)*1000);
            return `D${i + 1}: ${(unique[i] / Math.max(0.1, time)).toFixed(1)} unique fps · recent p95 ${percentile(recent,.95)?.toFixed(1) ?? "—"}ms`;
          }
          const r = s.summary(time, display);
          return `D${i + 1}: on time ${r.onTimePercent.toFixed(1)}% · p95 ${r.p95Ms?.toFixed(1) ?? "—"}ms · missed ${r.missedCuts}`;
        })
        .join("   ");
  }
  raf = requestAnimationFrame(tick);
}
async function persist(report: Record<string, unknown>) {
  records.push(report);
  reports.textContent = JSON.stringify(
    records.map(({ raw, schedule, ...r }) => r),
    null,
    2,
  );
  try {
    if(hosted){await saveBrowserResult(report);window.dispatchEvent(new Event("benchmark-result-saved"));return;}
    const r = await fetch("/benchmark-results", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(report),
    });
    if (!r.ok) throw new Error(await r.text());
    window.dispatchEvent(new Event("benchmark-result-saved"));
  } catch (e) {
    status.textContent = `Result remains downloadable; disk save failed: ${e}`;
  }
}
async function finish() {
  if (!playing) return;
  offset = Math.min(clock(), end);
  playing = false;
  stopAudio();
  cancelAnimationFrame(raf);
  const interval =
    percentile(
      frameTimes.filter((t) => t < 0.1),
      0.5,
    ) ?? 1 / 60;
  const stats = adapters.map((a) => a.stats());
  const gpuRenderer = presenter?.fxStats();
  if (gpuRenderer && 'validationErrors' in gpuRenderer && gpuRenderer.validationErrors.length)
    invalid.push('GPU validation failed: ' + gpuRenderer.validationErrors.join('; '));
  const result = {
    kind: "musical-run",
    ...settings,
    elapsed: offset,
    completed: offset >= end,
    invalid: [...new Set(invalid)],
    mainLoopStallsOver100ms: frameTimes.filter((t) => t > 0.1).length,
    gpuRenderer,
    displayIntervalMs: interval * 1000,
    allDecksReadyMs: readyMs,
    firstCorrectFrameFromLoadMs: firstMs,
    peakApplicationCacheBytes: Math.max(
      peakCacheBytes,
      stats.reduce((sum, s) => sum + Number(s.estimatedCacheBytes ?? 0), 0),
    ),
    programCuts,
    rack: {
      ...coverage.report(offset, isRemap() ? 24 : null),
      missedFrameLog,
      missedSelections: programTimes.filter(t => t < offset).length - programCuts.length,
      unreadySelections: programCuts.filter(c => !c.ready).length,
      lateSelections: programCuts.filter(c => c.submitted - c.scheduled > (isRemap() ? 1 / 24 : interval)).length,
    },
    observation:
      "source timestamp validation, then common requestAnimationFrame WebGPU submission; not physical scanout",
    decks: scores.map((s, i) => ({
      ...s.summary(offset, interval),
      uniqueFrameFps: unique[i] / offset,
      presentationUpdates: updates[i],
      unexpectedFreezeSeconds: freezeSeconds[i],
      longestExcessSourceErrorSeconds: longestBadDrift[i],
      stats: stats[i],
    })),
    schedule: schedules,
    raw: scores.map((s) => s.observations),
  };
  await persist(result);
  await cleanup();
  offset = 0;
  controls(false);
  play.disabled = false;
  pause.disabled = true;
  const rack = result.rack;
  for (const slot of rack.slots) {
    el(`deck-${slot.slot - 1}`).textContent =
      `Deck ${slot.slot} · PGM ${slot.selected ? slot.selectedCorrect + "/" + slot.selected : "unused"}\n` +
      `Missing ${slot.missing} · off target ${slot.stale}\nRepeated timestamps ${slot.repeatedPts}`;
  }
  status.textContent =
    `${rack.allCorrect}/${rack.submissions} draws on target · ${rack.slots.filter(s => s.selectedCorrect).length}/${clips.length} decks on PGM · ` +
    `${rack.missedSelections} missed · ${rack.lateSelections} late · ${rack.unreadySelections} unready` +
    (rack.skippedTicks === null ? "" : ` · ${rack.skippedTicks} skipped ticks`);
  finishRun?.();
  finishRun = null;
  captureState.finished = true;
}
play.onclick = () => void begin();
pause.onclick = () => {
  offset = clock();
  playing = false;
  stopAudio();
  adapters.forEach((a) => a.pause());
  cancelAnimationFrame(raf);
  epoch++;
  lastRaf = 0;
  invalid.push("interactive pause");
  play.disabled = false;
  pause.disabled = true;
  status.textContent = "Paused; Play resumes at the same musical position.";
};
el("reset").onclick = async () => {
  restoredRun=null;
  suiteCancelled = true;
  runId++;
  finishRun?.();
  finishRun = null;
  await cleanup();
  offset = 0;
  busy = false;
  controls(false);
  play.disabled = false;
  pause.disabled = true;
  status.textContent = "Reset. Ready.";
};
el<HTMLInputElement>("volume").oninput = () => {
  preview?.volume(Number(el<HTMLInputElement>("volume").value));
  if (gain) gain.gain.value = Number(el<HTMLInputElement>("volume").value);
};
el("download").onclick = () => {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(records, null, 2)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "musical-playback-results.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
el("suite").onclick = async () => {
  if (playing || busy) return;
  suiteCancelled = false;
  el<HTMLButtonElement>("suite").disabled = true;
  for (let trial = 0; trial < 3 && !suiteCancelled; trial++)
    for (const count of suiteCounts(availableCount())) {
      const candidates = ["beatsmaxxer", "mediabunny", "gpu-bank"];
      const order = [...candidates.slice(trial), ...candidates.slice(0, trial)];
      for (const backend of order) {
        if (suiteCancelled) break;
        select("mode").value = "cuts";
        select("fx-workload").value = "none";
        select("fx-immediates").value = select("fx-shared-bindings").value = "off";
        select("trigger").value = "midi";
        modeControls();
        select("backend").value = backend;
        select("count").value = String(count);
        if (!["rack","beat"].includes(select("view").value)) select("view").value = "switch";
        select("duration").value = "120";
        select("pattern").value = "midi-stems";
        el<HTMLInputElement>("seed").value = String(42 + trial);
        await new Promise<void>((resolve) => {
          finishRun = resolve;
          void begin();
        });
      }
    }
  el<HTMLButtonElement>("suite").disabled = false;
};
document.addEventListener("visibilitychange", () => {
  if (document.hidden && (playing || busy)) {
    suiteCancelled = true;
    invalid.push("hidden tab");
    if (playing) void finish();
  }
});
window.addEventListener("pagehide", () => {
  void cleanup();
});
const ready = init().catch((e) => {
  status.textContent = String(e);
  play.disabled = true;
});

function syncDeckOptions() {
  const available = availableCount();
  for (const option of select("count").options) option.disabled = Number(option.value) > available;
  const count = Number(select("count").value);
  for (const option of select("view").options)
    option.disabled = option.value.startsWith("deck-") && Number(option.value.slice(5)) > count;
  if (select("view").selectedOptions[0]?.disabled) select("view").value = "switch";
}
select("count").addEventListener("change", syncDeckOptions);
const rackPreset = el<HTMLButtonElement>("rack-preset");
function rackPlan() {
  const bytes = localClips.reduce((total, clip) => total + estimatedResidentBytes(clip), 0);
  const cap = [...select("budget").options].map(o => Number(o.value)).filter(Number.isFinite)
    .sort((a, b) => a - b).find(mib => mib * 2 ** 20 >= bytes);
  return { gib: (bytes / 2 ** 30).toFixed(2), cap };
}
rackPreset.onclick = () => {
  if (busy || playing || !localClips.length) return;
  const { gib, cap } = rackPlan();
  if (!cap) {
    status.textContent = `The full rack needs about ${gib} GiB, above the largest frame memory cap. Select fewer decks.`;
    return;
  }
  select("count").value = String(localClips.length);
  select("mode").value = "remap";
  select("backend").value = "gpu-bank";
  select("budget").value = String(cap);
  select("interpolation").value = "original";
  select("view").value = "rack";
  modeControls();
  syncDeckOptions();
  const drawer = rackPreset.closest("details");
  if (drawer) drawer.open = false;
  status.textContent = `${localClips.length} decks · 24 fps · PGM rotates every second · estimated ${gib} GiB. Press Play to start.`;
};
function mediaStatus() {
  updatePreviewButton();
  syncDeckOptions();
  rackPreset.hidden = !localClips.length;
  const { cap } = rackPlan();
  rackPreset.textContent = cap
    ? `Set up ${localClips.length} ${localClips.length === 1 ? "deck" : "decks"} · ${cap >= 1024 ? cap / 1024 + " GiB" : cap + " MiB"} cap`
    : "Check rack memory";
  el("media-summary").textContent =
    `${localClips.length ? localClips.length + (localClips.length === 1 ? " local video" : " local videos") : "8 demo clips"} · ${localAudio ? "local audio" : "Redline"}`;
  el("local-media-status").textContent = localClips.length || localAudio
    ? `${localClips.length ? localClips.length + (localClips.length === 1 ? " local video" : " local videos") : "Demo videos"} · ${localAudio ? "local audio" : "Redline audio"}. Media stays in this page session; never uploaded.`
    : "Demo media ready: 8 Beatsmaxxer clips (720p and 1080p) with the Redline track, MIDI and Essentia analysis, served from prep/fixtures/test-media/benchmark. Choose files to test your own.";
  el("local-bpm-label").hidden = !localAudio;
  select("trigger").disabled = !!localAudio;
  if (hosted) {
    el("use-fixtures").textContent = "Restore Redline";
    el("trigger-media").hidden = !!localAudio;
    el("media-summary").textContent = [localClips.length ? localClips.length + " local clips" : "Redline · 10 public clips", localAudio ? "Local audio" : "Redline soundtrack"].join(" · ");
    el("local-media-status").textContent = "Public clips load on Play. Your own files stay in this browser session. Local audio uses energy and BPM instead of MIDI.";
  }
}
el<HTMLInputElement>("local-videos").onchange = async () => {
  if (busy || playing) return;
  const ticket = ++runId;
  busy = true;
  controls(true);
  try {
    status.textContent = "Inspecting local files…";
    play.disabled = true;
    const chosen = Array.from(el<HTMLInputElement>("local-videos").files ?? []);
    const clips = await inspectLocalVideos(chosen);
    if (ticket !== runId) {
      clips.forEach((c) => URL.revokeObjectURL(c.url));
      return;
    }
    localClips.forEach((c) => URL.revokeObjectURL(c.url));
    localClips = clips;
    select("count").value = String(clips.length);
    select("interpolation").value = "original";
    mediaStatus();
    status.textContent = `${clips.length} videos ready · resident bank estimate ${rackPlan().gib} GiB.`;
  } catch (e) {
    // Drop any earlier selection so the status never describes stale clips.
    localClips.forEach((c) => URL.revokeObjectURL(c.url));
    localClips = [];
    select("count").value = hosted ? "2" : String(manifest.clips.length);
    el<HTMLInputElement>("local-videos").value = "";
    mediaStatus();
    status.textContent = String(e);
  } finally {
    if (ticket === runId) {
      busy = false;
      controls(false);
      play.disabled = !navigator.gpu;
    }
  }
};
el<HTMLInputElement>("local-audio").onchange = async () => {
  if (busy || playing) return;
  const file = el<HTMLInputElement>("local-audio").files?.[0];
  if (!file) return;
  const ticket = ++runId;
  busy = true;
  controls(true);
  try {
    play.disabled = true;
    status.textContent = "Decoding local audio in browser memory…";
    context ??= new AudioContext();
    const bytes = await file.arrayBuffer(),
      hash = await fingerprint(bytes);
    const decoded = await context.decodeAudioData(bytes);
    if (ticket !== runId) return;
    if (decoded.duration <= 0) throw Error("Audio has no duration");
    localAudio = decoded;
    localAudioHash = hash;
    mediaStatus();
    status.textContent =
      "Local audio ready. Set its BPM for musical subdivisions.";
  } catch (e) {
    status.textContent = String(e);
  } finally {
    if (ticket === runId) {
      busy = false;
      controls(false);
      play.disabled = !navigator.gpu;
    }
  }
};
el("use-fixtures").onclick = () => {
  if (busy || playing) return;
  localClips.forEach((c) => URL.revokeObjectURL(c.url));
  localClips = [];
  select("count").value = hosted ? "2" : String(manifest.clips.length);
  localAudio = null;
  localAudioHash = "";
  bufferUrl = "";
  el<HTMLInputElement>("local-videos").value = "";
  el<HTMLInputElement>("local-audio").value = "";
  mediaStatus();
  restoredRun = null;
  status.textContent = hosted ? "Redline restored." : "Included media restored.";
};
window.addEventListener("benchmark-leave-lab", () => {
  if (playing || busy) el<HTMLButtonElement>("reset").click();
});
window.addEventListener("pagehide", () => {
  localClips.forEach((c) => URL.revokeObjectURL(c.url));
});
if (!navigator.gpu) {
  el("capabilities").textContent =
    "WebGPU unavailable · results remain browsable";
  play.disabled = true;
} else {
  el("capabilities").textContent =
    "WebGPU available · MP4 codec support depends on your browser";
}

let restoredRun: Record<string, any> | null = null;
window.addEventListener('benchmark-reload', async event => {
  const report=(event as CustomEvent).detail;
  suiteCancelled=true;runId++;finishRun?.();finishRun=null;await cleanup();offset=0;busy=false;controls(false);
  const set=(id:string,value:unknown,numeric=false)=>{
    const control=select(id),text=String(value);
    if(numeric&&Number.isFinite(Number(value))&&Number(value)>0&&!Array.from(control.options).some(o=>o.value===text))control.add(new Option(text,text));
    if(Array.from(control.options).some(o=>o.value===text))control.value=text;
  };
  set('backend',report.backend);set('mode',report.mode??'cuts');set('count',report.count,true);set('duration',report.duration??report.elapsed,true);
  set('fx-workload',report.fxWorkload??'none');set('fx-immediates',report.fxImmediates?'on':'off');set('fx-shared-bindings',report.fxSharedBindings?'on':'off');
  set('resolution',report.resolution);set('trigger',report.signal??(report.pattern==='midi-stems'?'midi':'legacy'));set('pattern',report.pattern);
  set('speed',report.action);set('view',report.programView??'switch');set('groove',report.groove??'straight');set('repeats',report.repeatStyle??'fixed');el<HTMLInputElement>('density').value=String(Math.round((report.density??1)*100));set('interpolation',report.interpolation??'original');
  if(report.cacheBudgetBytes)set('budget',report.cacheBudgetBytes/2**20,true);
  el<HTMLInputElement>('seed').value=String(report.seed??42);
  const bpm=/local-energy-v1-bpm-(.+)/.exec(report.gridHash??'');if(bpm)el<HTMLInputElement>('local-bpm').value=bpm[1];
  const custom=report.clips?.some((c:any)=>String(c.url).startsWith('local-video'));
  if(!custom){localClips.forEach(c=>URL.revokeObjectURL(c.url));localClips=[];el<HTMLInputElement>('local-videos').value='';}
  if(report.signal!=='local-energy'){localAudio=null;localAudioHash='';bufferUrl='';el<HTMLInputElement>('local-audio').value='';}
  restoredRun=report;modeControls();mediaStatus();el<HTMLButtonElement>('tab-lab').click();play.disabled=false;pause.disabled=true;
  updatePreviewButton();
  if (hosted && !custom && !report.clips?.[0]?.url?.startsWith('/demo-media/')) {
    restoredRun = null;
    select("interpolation").value = "original";
    select("resolution").value = "720";
    status.textContent = "Historical settings on public Redline clips. Different sources · results are recorded separately.";
    return;
  }
  status.textContent='Run settings restored. '+(custom||report.signal==='local-energy'?'Reselect matching local media if needed; hashes are checked before playback. ':'Included media is available. ')+ 'Press Play to rerun with the current engine; historical measurements are unchanged.';
});

/**
 * Capture mode for demo recordings and scripted runs:
 * /benchmark?capture&autoplay&backend=gpu-bank&count=8&trigger=midi&duration=30
 * Any control id can be passed as a query parameter. `capture` frames only the stage.
 */
const captureState: {
  audioStartedAt?: number;
  audioOffset?: number;
  audioUrl?: string;
  finished?: boolean;
  saved?: boolean;
  error?: string;
} = ((window as any).frameLab = {});

/** Record this tab (video + tab audio) for the length of one run, then upload it to the local server. */
async function recordRun(name: string) {
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: { frameRate: 60, width: 1920, height: 1080 },
    audio: { suppressLocalAudioPlayback: true } as MediaTrackConstraints,
    preferCurrentTab: true,
    selfBrowserSurface: "include",
  } as DisplayMediaStreamOptions);
  // Never record anything but this tab (a screen or window could expose other apps).
  const surface = (stream.getVideoTracks()[0]?.getSettings() as { displaySurface?: string }).displaySurface;
  if (surface !== "browser") {
    stream.getTracks().forEach((t) => t.stop());
    throw new Error(`expected this tab, got ${surface ?? "unknown"} surface`);
  }
  const mime = ["video/mp4;codecs=avc1.640033,mp4a.40.2", "video/webm;codecs=vp9,opus"].find((t) =>
    MediaRecorder.isTypeSupported(t),
  )!;
  const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 16e6, audioBitsPerSecond: 256e3 });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  recorder.start(1000);
  await new Promise<void>((resolve) => {
    const check = setInterval(() => {
      if (captureState.finished || captureState.error) {
        clearInterval(check);
        setTimeout(resolve, 1200);
      }
    }, 100);
  });
  await new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
    recorder.stop();
  });
  stream.getTracks().forEach((t) => t.stop());
  const extension = mime.startsWith("video/mp4") ? "mp4" : "webm";
  await fetch(`/captures/${name}.${extension}`, { method: "POST", body: new Blob(chunks, { type: mime }) });
  captureState.saved = true;
}
/** Run settings a preset or URL can carry; local media files are never stored. */
const PRESET_FIELDS = ["mode", "backend", "count", "duration", "resolution", "budget", "trigger", "pattern", "speed", "view", "groove", "density", "repeats", "interpolation", "seed", "volume", "fx-workload", "fx-immediates", "fx-shared-bindings"];
const picker = select("example");
examples.forEach((e, index) => picker.add(new Option(e.name, String(index))));
function applyExample(index: number) {
  const example = examples[index];
  if (!example || busy || playing || !manifest) return;
  restoredRun = null;
  picker.value = String(index);
  select("preset").value = "";
  el<HTMLButtonElement>("preset-delete").disabled = true;
  for (const [id, value] of Object.entries(example.settings))
    el<HTMLInputElement>(id).value = value;
  stopPreview();
  if (!localClips.length) select("resolution").value = "720";
  select("budget").value = "24576";
  modeControls();
  syncDeckOptions();
  syncHelp();
  el("example-detail").textContent = example.detail;
  status.textContent = example.name + " · " + select("count").value + " decks · " +
    (localAudio ? "Local audio uses energy triggers. " : "") + "Press Play.";
}
picker.onchange = () => { if (picker.value) applyExample(Number(picker.value)); };
for (const button of document.querySelectorAll<HTMLButtonElement>("[data-example]")) {
  button.onclick = async () => {
    await ready;
    if (!manifest || busy || playing) return;
    el<HTMLButtonElement>("tab-lab").click();
    if (!localClips.length) select("count").value = "2";
    applyExample(Number(button.dataset.example));
    requestAnimationFrame(() => document.querySelector(".tabs")?.scrollIntoView());
    if (navigator.gpu) void begin();
    else status.textContent = "Playback requires WebGPU. Recorded runs remain available in Results.";
  };
}
function clearExample() {
  picker.value = "";
  el("example-detail").textContent = "Apply a rhythm and effect to the current decks.";
}
for (const id of PRESET_FIELDS) {
  if (!["volume","count","budget"].includes(id)) el(id).addEventListener("change",clearExample);
}
window.addEventListener("benchmark-reload", clearExample);
el("rack-preset").addEventListener("click", clearExample);
const PRESET_KEY = "frame-lab-presets";
const readPresets = (): Record<string, Record<string, string>> => {
  try { return JSON.parse(localStorage.getItem(PRESET_KEY) ?? "{}"); } catch { return {}; }
};
const writePresets = (presets: Record<string, Record<string, string>>) => {
  try { localStorage.setItem(PRESET_KEY, JSON.stringify(presets)); } catch { status.textContent = "Presets could not be saved in this browser."; }
};
function renderPresets(selected = "") {
  const list = select("preset");
  list.replaceChildren(new Option("My presets", ""));
  for (const name of Object.keys(readPresets()).sort()) list.add(new Option(name, name));
  list.value = selected;
  el<HTMLButtonElement>("preset-delete").disabled = !selected;
}
select("preset").onchange = () => {
  const name = select("preset").value, preset = readPresets()[name];
  el<HTMLButtonElement>("preset-delete").disabled = !name;
  if (!preset || playing || busy) return;
  clearExample();
  restoredRun = null;
  select("fx-workload").value = "none";
  select("fx-immediates").value = select("fx-shared-bindings").value = "off";
  for (const id of PRESET_FIELDS) {
    const control = document.getElementById(id) as HTMLSelectElement | HTMLInputElement | null;
    if (!control || preset[id] === undefined) continue;
    if (hosted && (id === "resolution" || id === "interpolation")) continue;
    if (control instanceof HTMLSelectElement && ![...control.options].some((o) => !o.disabled && o.value === preset[id])) continue;
    control.value = preset[id];
  }
  modeControls();
  stopPreview();
  if (gain) gain.gain.value = Number(el<HTMLInputElement>("volume").value);
  syncDeckOptions();
  status.textContent = `Preset "${name}" loaded. Press Play.`;
};
el("preset-save").onclick = () => {
  const name = prompt("Preset name", select("preset").value || "")?.trim();
  if (!name) return;
  const presets = readPresets();
  presets[name] = Object.fromEntries(
    PRESET_FIELDS.flatMap((id) => {
      const control = document.getElementById(id) as HTMLInputElement | null;
      return control ? [[id, control.value]] : [];
    }),
  );
  writePresets(presets);
  renderPresets(name);
  status.textContent = `Preset "${name}" saved in this browser.`;
};
el("preset-delete").onclick = () => {
  const name = select("preset").value;
  if (!name || !confirm(`Delete preset "${name}"?`)) return;
  const presets = readPresets();
  delete presets[name];
  writePresets(presets);
  renderPresets();
};
renderPresets();
{
  const params = new URLSearchParams(location.search);
  if (params.has("capture")) document.body.classList.add("capture");
  if (params.size) {
    void ready.then(() => {
      if (params.has("example")) {
        const index = examples.findIndex(e => e.name.toLowerCase().replaceAll(" ", "-") === params.get("example"));
        if (index >= 0) {
          el<HTMLButtonElement>("tab-lab").click();
          applyExample(index);
        }
      }
      for (const id of PRESET_FIELDS) {
        if (hosted && (id === "resolution" || id === "interpolation")) continue;
        const value = params.get(id);
        if (value === null) continue;
        const control = document.getElementById(id) as HTMLSelectElement | HTMLInputElement | null;
        if (!control) continue;
        if (control instanceof HTMLSelectElement && ![...control.options].some((o) => o.value === value))
          control.add(new Option(value, value));
        control.value = value;
        if (id === "mode") modeControls();
        if (id === "volume" && gain) gain.gain.value = Number(value);
      }
      modeControls();
      if (params.has("capture") || params.has("lab")) el<HTMLButtonElement>("tab-lab").click();
      updatePreviewButton();
      if (params.has("capture")) {
        const label = (id: string) => select(id).selectedOptions[0]?.textContent?.trim() ?? "";
        const title = document.createElement("div");
        title.id = "capture-title";
        const detail = document.createElement("span");
        detail.textContent = [
          label("backend"),
          `${select("count").value} decks · ${select("resolution").value}p`,
          ...(isRemap() ? [label("speed")] : [label("trigger"), label("groove")]),
        ].join("  ·  ");
        title.append("FRAME LAB", detail);
        el("beat").before(title);
      }
      // Scripted recorders read progress from the page title (no CDP client needed).
      setInterval(() => {
        document.title = captureState.error
          ? "frame-lab:error " + captureState.error.slice(0, 160)
          : captureState.saved
            ? "frame-lab:saved"
            : captureState.finished
            ? "frame-lab:done"
            : captureState.audioStartedAt
              ? "frame-lab:playing"
              : "frame-lab:loading";
      }, 100);
      if (params.has("autoplay")) {
        const observer = new MutationObserver(() => {
          if (/^Error|failed|requires|Choose|Select/i.test(status.textContent ?? "")) captureState.error = status.textContent!;
        });
        observer.observe(status, { childList: true, characterData: true, subtree: true });
        const record = params.get("record");
        if (record)
          void recordRun(record).catch((e) => (captureState.error = "Recording failed: " + e));
        // Let the recorder spin up so the clip opens on the preload, not mid-run.
        setTimeout(() => void begin(), record ? 1500 : 0);
      }
    });
  }
}

// Workspace shortcuts: Space play/pause, F full screen, I stats panel.
const INSPECTOR_KEY = "frame-lab-inspector";
function setInspector(open: boolean) {
  document.body.classList.toggle("inspector-closed", !open);
  el("toggle-inspector").setAttribute("aria-pressed", String(open));
  try { localStorage.setItem(INSPECTOR_KEY, open ? "1" : "0"); } catch {}
}
try { setInspector(localStorage.getItem(INSPECTOR_KEY) !== "0"); } catch { setInspector(true); }
el("toggle-inspector").onclick = () => setInspector(document.body.classList.contains("inspector-closed"));
const toggleFullscreen = () => {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.querySelector<HTMLElement>(".stage")!.requestFullscreen();
};
el("fullscreen").onclick = toggleFullscreen;
el("reset").addEventListener("click", () => document.body.classList.remove("lab-playing"));
document.addEventListener("keydown", (e) => {
  const target = e.target as HTMLElement;
  if (!document.body.classList.contains("lab-view") || e.ctrlKey || e.metaKey || e.altKey) return;
  if (target.closest("input, select, textarea, [contenteditable]")) return;
  if (e.key === "f" || e.key === "F") { e.preventDefault(); toggleFullscreen(); }
  else if (e.key === "i" || e.key === "I") { e.preventDefault(); el("toggle-inspector").click(); }
  else if (e.key === " " && target.tagName !== "BUTTON") {
    e.preventDefault();
    (playing ? pause : play).click();
  }
});
