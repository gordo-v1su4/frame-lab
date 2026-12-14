import type { Grid } from "./schedule";
import { outputTime } from "./output-time";

export interface Hit {
  time: number;
  strength: number;
  note?: number;
  source: string;
}

export function sourceHits(grid: Grid): Hit[] {
  const channels = grid.triggerChannels ?? [];
  return channels.flatMap(channel => channel.events.map(event => ({
    ...event, source: channel.name,
  }))).sort((a,b) => a.time - b.time);
}

export function pitch(note: number) {
  return 440 * 2 ** ((note - 69) / 12);
}

export function noteName(note: number) {
  return ["C","C♯","D","D♯","E","F","F♯","G","G♯","A","A♯","B"][note % 12] +
    (Math.floor(note / 12) - 1);
}

// Advance through all coincident notes once. A held note never retriggers.
export class HitCursor {
  private next = 0;
  constructor(private readonly hits: Hit[]) {}
  advance(time: number) {
    let latest: Hit | undefined;
    while (this.next < this.hits.length && this.hits[this.next].time <= time) {
      const hit = this.hits[this.next++];
      if (!latest || hit.time > latest.time || hit.strength > latest.strength) latest = hit;
    }
    return latest;
  }
}

// The Redline export contains note-ons only. A short decay keeps fast runs distinct.
export function scheduleTone(ctx: BaseAudioContext, bus: AudioNode, hit: Hit, at: number) {
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  const midi = hit.note !== undefined;
  const decay = midi ? .24 : .065;
  osc.type = hit.source === "synth" ? "triangle" : "sine";
  osc.frequency.value = midi ? pitch(hit.note!) : 1050;
  const level = .045 + .105 * Math.sqrt(Math.min(1, Math.max(0, hit.strength)));
  env.gain.setValueAtTime(0, at);
  env.gain.linearRampToValueAtTime(level, at + .004);
  env.gain.exponentialRampToValueAtTime(.0001, at + decay);
  osc.connect(env).connect(bus);
  osc.start(at);
  osc.stop(at + decay);
}

export function audition(ctx: AudioContext, hits: Hit[], volume: number,
  show: (hit: Hit) => void, finished: () => void) {
  const bus = ctx.createGain();
  bus.gain.value = volume;
  bus.connect(ctx.destination);
  const cursor = new HitCursor(hits);
  const origin = ctx.currentTime + .055 - hits[0].time;
  let index = 0, frame = 0;
  function update() {
    const now = ctx.currentTime;
    while (index < hits.length && origin + hits[index].time < now + .16) {
      const hit = hits[index++];
      const at = origin + hit.time;
      if (at >= now - .02) scheduleTone(ctx, bus, hit, Math.max(at, now));
    }
    const time = outputTime(ctx.getOutputTimestamp?.(), performance.now(), now, ctx.outputLatency) - origin;
    const hit = cursor.advance(time);
    if (hit) show(hit);
    if (time > hits[hits.length - 1].time + .3) finished();
    else frame = requestAnimationFrame(update);
  }
  frame = requestAnimationFrame(update);
  return {
    volume(value: number) { bus.gain.setTargetAtTime(value, ctx.currentTime, .01); },
    stop() {
      cancelAnimationFrame(frame);
      bus.gain.setTargetAtTime(0, ctx.currentTime, .003);
      setTimeout(() => bus.disconnect(), 25);
    },
  };
}
