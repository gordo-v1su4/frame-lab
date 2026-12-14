import { beatTime, type Grid } from "./schedule";
import { nextGrooveBeat } from "./vendor/groove";

// Always work from the song grid. Repeated additions of nominal seconds
// drift on a measured grid and turn swing into straight time on a seek.
export function rotationTimes(grid: Grid, end: number) {
  const interval=1;
  const times: number[] = [];
  for (let beat=0, i=0; i<200000; i++) {
    const t=beatTime(grid,beat);
    if (!Number.isFinite(t)||t>=end) break;
    if (t>=0) times.push(t);
    const feel=grid.groove==="swing"?1:grid.groove==="dotted"?2:0;
    if(grid.groove==="varied"){
      // Blocks each span six beats, an integral number of all three grids.
      const offset=6*Math.floor(beat/6);
      const mode=(offset/6%3) as 0|1|2;
      beat=offset+nextGrooveBeat(beat-offset+1e-7,interval,mode);
    }else beat=nextGrooveBeat(beat+1e-7,interval,feel);
  }
  return times;
}

export const MAX_LOCAL_DECKS = 12;

export function rackTile(index: number, count: number): [number, number, number, number] {
  // Keep the historical eight-deck comparison identical on the same canvas.
  const columns = count > 8 ? 6 : 4;
  const width = 1920 / columns;
  const height = width * 9 / 16;
  return [(index % columns) * width, 720 + Math.floor(index / columns) * height, width, height];
}

export function suiteCounts(available: number) {
  return [...new Set([1, 4, 6, 8, available])].filter(n => n <= available);
}

export class RackCoverage {
  submissions = 0;
  allPresent = 0;
  allCorrect = 0;
  private last: (number | undefined)[] = [];
  private lastTick=-1;
  private extraDraws=0;
  readonly slots;
  constructor(count: number) {
    this.slots = Array.from({length: count}, (_, i) => ({
      slot: i + 1, present: 0, missing: 0, stale: 0, repeatedPts: 0,
      selected: 0, selectedCorrect: 0,
    }));
  }
  submit(program: number, held: ({pts: number} | null)[], correct: boolean[], tick?:number) {
    this.submissions++;
    if(tick!==undefined){
      if(tick===this.lastTick)this.extraDraws++;
      this.lastTick=tick;
    }
    let present = true, onTarget = true;
    for (const [i, slot] of this.slots.entries()) {
      const frame = held[i];
      if (!frame) present = false;
      if (!frame || !correct[i]) onTarget = false;
      if (i === program) {
        slot.selected++;
        if (frame && correct[i]) slot.selectedCorrect++;
      }
      if (!frame) slot.missing++;
      else {
        slot.present++;
        if (!correct[i]) slot.stale++;
        if (frame.pts === this.last[i]) slot.repeatedPts++;
      }
      this.last[i] = frame?.pts;
    }
    if (present) this.allPresent++;
    if (onTarget) this.allCorrect++;
  }
  report(elapsed: number, cadence: number | null) {
    return {
      submissions: this.submissions, allPresent: this.allPresent, allCorrect: this.allCorrect,
      sameTickDraws: cadence ? this.extraDraws : null,
      skippedTicks: cadence ? Math.max(0, Math.ceil(elapsed * cadence - 1e-8) - (this.submissions-this.extraDraws)) : null,
      slots: this.slots,
    };
  }
}
