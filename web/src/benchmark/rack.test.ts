import { expect, test } from "bun:test";
import { RackCoverage, rackTile, suiteCounts, rotationTimes } from "./rack";
import { inspectLocalVideos } from "./local-media";

test("every active deck fits within two rows without changing the eight-deck baseline", () => {
  expect(rackTile(7, 8)).toEqual([1440, 990, 480, 270]);
  expect(rackTile(11, 12)).toEqual([1600, 900, 320, 180]);
  for (let n = 1; n <= 12; n++) {
    const cells = new Set<string>();
    for (let i = 0; i < n; i++) {
      const [x, y, w, h] = rackTile(i, n);
      expect(x + w <= 1920 && y >= 720 && y + h <= 1260).toBe(true);
      cells.add([x, y].join());
    }
    expect(cells.size).toBe(n);
    expect(suiteCounts(n).at(-1)).toBe(n);
  }
  expect(suiteCounts(8)).toEqual([1, 4, 6, 8]);
  expect(suiteCounts(12)).toEqual([1, 4, 6, 8, 12]);
});

test("over-capacity imports fail before decoding instead of silently dropping files", async () => {
  await expect(inspectLocalVideos(Array(13).fill(new File([], "test.mp4")))).rejects.toThrow("at most 12");
});

test("fast rotation stays on a changing song grid for straight, swing and dotted", () => {
  const grid = {beats: [0,.5,1.1,1.7,2.2,2.7,3.2], duration: 3.2, bpm: 120};
  expect(rotationTimes({...grid,groove:"straight"},2.2)).toEqual([0,.5,1.1,1.7]);
  const swing = rotationTimes({...grid,groove:"swing"},2.2);
  expect(swing).toHaveLength(4);
  expect(swing[1]).toBeCloseTo(.7);
  expect(swing[3]).toBeCloseTo(1.7+.5/3);
  const dotted=rotationTimes({...grid,groove:"dotted"},2.2);
  expect(dotted).toHaveLength(3);
  expect(dotted[1]).toBeCloseTo(.8);
  expect(dotted[2]).toBeCloseTo(1.7);
  for(const groove of ['straight','swing','dotted','varied'] as const){
    const times=rotationTimes({...grid,groove},30);
    expect(times.length).toBeGreaterThan(34);
    expect(times.length).toBeLessThanOrEqual(61);
    expect(times.every((t,i)=>t<30&&(!i||t>times[i-1]))).toBe(true);
  }
});

test("coverage separates holding, correct PTS, program selection and skipped ticks", () => {
  const rack = new RackCoverage(2);
  rack.submit(1, [{pts: 0}, null], [true, false]);
  rack.submit(0, [{pts: 0}, {pts: 2}], [false, true]);
  rack.submit(1, [{pts: 1}, {pts: 2}], [true, true]);
  expect(rack.report(4 / 24, 24)).toMatchObject({
    allPresent: 2, allCorrect: 1, submissions: 3, skippedTicks: 1,
    slots: [
      {missing: 0, stale: 1, repeatedPts: 1, selected: 1, selectedCorrect: 0},
      {missing: 1, stale: 0, repeatedPts: 1, selected: 2, selectedCorrect: 1},
    ],
  });
  expect(rack.report(5, null).skippedTicks).toBeNull();
});

test("an extra program cut within a tick cannot hide a missed output frame",()=>{
  const rack=new RackCoverage(1);
  for(const tick of [0,1,1,3])rack.submit(0,[{pts:tick/24}],[true],tick);
  expect(rack.report(4/24,24)).toMatchObject({submissions:4,sameTickDraws:1,skippedTicks:1});
});

test("a missing texture, missing score, or sparse array cannot pass a full rack", () => {
  const rack = new RackCoverage(3);
  rack.submit(2, [{pts: 1}, {pts: 2}], [true, true, true]);
  rack.submit(1, new Array(3), new Array(3));
  rack.submit(0, [{pts: 2}, {pts: 3}, {pts: 4}], []);
  expect(rack.report(3 / 24, 24)).toMatchObject({
    submissions: 3, allPresent: 1, allCorrect: 0, skippedTicks: 0,
    slots: [{selectedCorrect: 0}, {selectedCorrect: 0}, {selectedCorrect: 0, missing: 2}],
  });
});
