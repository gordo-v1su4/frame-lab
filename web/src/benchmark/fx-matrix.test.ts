import { expect, test } from 'bun:test';
import { fxExperimentSlots } from './fx-matrix';
import { summarizeRun, differences } from './results-model';

const reference = { file: '100-reference.json', kind: 'musical-run', backend: 'gpu-bank', count: 8,
  schemaVersion: 10, completed: true, invalid: [], elapsed: 30, duration: 30, resolution: '720', seed: 42,
  signal: 'mix-onsets', groove: 'straight', audioHash: 'audio', gridHash: 'grid', clips: [{ sha256: 'clip' }],
  decks: [{ cuts: 100, onTimeCuts: 92, p95Ms: 18, missedCuts: 0 }] };

test('historical winner supplies matching controls but never invented feature measurements', () => {
  const slots = fxExperimentSlots([reference]);
  expect(slots).toHaveLength(4);
  expect(slots.map(s => s.measured)).toEqual([null, null, null, null]);
  expect(slots.map(s => [s.immediates, s.sharedBindings])).toEqual([[false,false],[true,false],[false,true],[true,true]]);
  expect(summarizeRun(reference).immediates).toBe('Not recorded');
  expect(slots[3].settings.clips).toBe(reference.clips);
});

test('fills only the measured cell, rejecting incomplete, invalid or changed-media evidence', () => {
  const both = { ...reference, file: '200-both.json', fxExperimentReference: reference.file,
    fxWorkload: 'pulse-v1', fxImmediates: true, fxSharedBindings: true };
  expect(fxExperimentSlots([reference, both]).map(s => !!s.measured)).toEqual([false,false,false,true]);
  for (const changed of [{ completed: false }, { invalid: ['hidden tab'] }, { clips: [{ sha256: 'other' }] }, { seed: 7 }])
    expect(fxExperimentSlots([reference, { ...both, ...changed }]).every(s => s.measured === null)).toBe(true);
  expect(differences(reference, both)).toContain('fxWorkload');
});

test('all new cells use the current baseline analysis rather than an old winner fingerprint', () => {
  const baseline = { ...reference, file: '200-baseline.json', fxWorkload: 'pulse-v1',
    fxExperimentReference: reference.file, fxImmediates: false, fxSharedBindings: false, gridHash: 'current-grid', density: 1, repeatStyle: 'fixed' };
  const both = { ...baseline, file: '300-both.json', fxImmediates: true, fxSharedBindings: true };
  expect(fxExperimentSlots([reference, baseline, both]).map(s => !!s.measured)).toEqual([true,false,false,true]);
  expect(fxExperimentSlots([reference, baseline, { ...both, gridHash: 'grid' }])[3].measured).toBeNull();
});
