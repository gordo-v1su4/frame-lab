import { expect, test } from "bun:test";
import { HitCursor, noteName, pitch, sourceHits } from "./trigger-preview";

test("the source monitor preserves chord tones and advances only at event times", () => {
  const hits = sourceHits({
    duration: 10, beats: [], bpm: 120,
    triggerChannels: [
      {name:"bass", events:[{time:2, strength:.35, note:45}]},
      {name:"synth", events:[{time:1, strength:.2, note:61},{time:2, strength:.8, note:69}]},
    ],
  });
  expect(hits.map(h=>h.note)).toEqual([61,45,69]);
  const cursor = new HitCursor(hits);
  expect(cursor.advance(.9)).toBeUndefined();
  expect(cursor.advance(1)?.note).toBe(61);
  expect(cursor.advance(1.01)).toBeUndefined();
  expect(cursor.advance(2)?.note).toBe(69);
  expect(cursor.advance(9)).toBeUndefined();
});

test("MIDI tuning and labels agree across octaves", () => {
  expect(pitch(69)).toBe(440);
  expect(pitch(57)).toBe(220);
  expect(noteName(60)).toBe("C4");
  expect(noteName(66)).toBe("F♯4");
  expect(noteName(36)).toBe("C2");
});
