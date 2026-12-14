import {expect,test} from "bun:test";
import {outputTime} from "./output-time";

test("the same sound clock survives changes in output callback phase",()=>{
  const times=[{contextTime:2,performanceTime:3200},{contextTime:2.05,performanceTime:3250}];
  expect(outputTime(times[0],3220,2.08,.06)).toBeCloseTo(2.02);
  expect(outputTime(times[1],3251,2.12,.06)).toBeCloseTo(2.051);
  expect(outputTime(times[1],3245,2.12,.06)).toBeCloseTo(2.045);
});
test("projection is bounded by the processing head and rejects stale or missing timestamps",()=>{
  expect(outputTime({contextTime:5.99,performanceTime:100},150,6,.02)).toBe(6);
  expect(outputTime({contextTime:1,performanceTime:100},2000,6,.02)).toBeCloseTo(5.98);
  expect(outputTime(undefined,120,0,.02)).toBe(0);
  expect(outputTime({contextTime:2},2150,2.04,.02)).toBe(2);
});
