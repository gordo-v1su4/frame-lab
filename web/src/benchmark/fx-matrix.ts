import { summarizeRun, type SavedRun } from './results-model';
const comparisonValue = (run: SavedRun, key: string) =>
  key === 'density' ? run[key] ?? 1 : key === 'repeatStyle' ? run[key] ?? 'fixed' : run[key];

/** Keep pending experiment slots separate from measured evidence. Older runs
 * have no feature provenance and must never be relabeled as an Off/Off test. */
export function fxExperimentSlots(runs: SavedRun[]) {
  const reference = runs.map(summarizeRun).filter(r =>
    r.backend === 'gpu-bank' && (!r.raw.fxWorkload || r.raw.fxWorkload === 'none') &&
    r.raw.completed && !r.raw.invalid?.length && r.mode === 'cuts' && r.count === 8 && r.onTime !== null
  ).sort((a, b) => b.onTime! - a.onTime! || (a.p95 ?? Infinity) - (b.p95 ?? Infinity))[0];
  if (!reference) return [];
  const baseline = runs.filter(r => r.backend === 'gpu-bank' && r.completed && !r.invalid?.length &&
    r.fxWorkload === 'pulse-v1' && r.fxExperimentReference === reference.id &&
    r.fxImmediates === false && r.fxSharedBindings === false && r.count === 8 && r.duration === 30 &&
    ['resolution', 'seed', 'signal', 'groove', 'pattern', 'mode', 'action', 'programView', 'outputCadenceFps', 'interpolation', 'density', 'repeatStyle', 'cacheBudgetBytes']
      .every(key => JSON.stringify(comparisonValue(r, key)) === JSON.stringify(comparisonValue(reference.raw, key)))
  ).sort((a, b) => String(b.file ?? b.id).localeCompare(String(a.file ?? a.id)))[0];
  return [
    { label: 'Baseline', immediates: false, sharedBindings: false },
    { label: 'Immediates only', immediates: true, sharedBindings: false },
    { label: 'Shared bindings only', immediates: false, sharedBindings: true },
    { label: 'Both', immediates: true, sharedBindings: true }
  ].map(slot => {
    const settings: SavedRun = { ...(baseline ?? reference.raw), duration: 30, fxWorkload: 'pulse-v1',
      fxImmediates: slot.immediates, fxSharedBindings: slot.sharedBindings,
      fxExperimentReference: reference.id };
    // Historical winners supply controls; current baseline supplies authoritative
    // media/analysis fingerprints. Old analysis versions are not new evidence.
    const expected = baseline ?? settings;
    const measured = runs.filter(r => r.backend === 'gpu-bank' && r.completed && !r.invalid?.length &&
      r.fxWorkload === 'pulse-v1' && r.fxExperimentReference === reference.id &&
      r.fxImmediates === slot.immediates && r.fxSharedBindings === slot.sharedBindings &&
      r.count === expected.count && r.duration === expected.duration && r.resolution === expected.resolution &&
      r.seed === expected.seed && r.signal === expected.signal && r.groove === expected.groove &&
      r.audioHash === expected.audioHash && r.gridHash === expected.gridHash &&
      ['pattern', 'mode', 'action', 'programView', 'outputCadenceFps', 'interpolation', 'density', 'repeatStyle', 'cacheBudgetBytes', 'userAgent', 'canvas']
        .every(key => JSON.stringify(comparisonValue(r, key)) === JSON.stringify(comparisonValue(expected, key))) &&
      JSON.stringify(r.clips?.map((c: any) => c.sha256)) === JSON.stringify(expected.clips?.map((c: any) => c.sha256))
    ).sort((a, b) => String(b.file ?? b.id).localeCompare(String(a.file ?? a.id)))[0];
    return { ...slot, settings, reference, measured: measured ? summarizeRun(measured) : null };
  });
}
