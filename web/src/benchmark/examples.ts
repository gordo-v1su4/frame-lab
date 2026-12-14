const base = {
  backend: "gpu-bank", mode: "cuts", pattern: "cuts-only", trigger: "midi",
  speed: "speed-normal", view: "switch", groove: "straight", density: "100",
  repeats: "fixed", interpolation: "original", seed: "42", duration: "30",
  "fx-workload": "none", "fx-immediates": "off", "fx-shared-bindings": "off",
};

function example(name: string, detail: string, changes: Partial<typeof base>) {
  return { name, detail, settings: {...base, ...changes} };
}
const pulse = {mode:"remap", view:"beat", pattern:"midi-stems", speed:"speed-ramp", "fx-workload":"pulse-v1"};
export const examples = [
  example("Straight pulse", "One cut per beat · MIDI ramps · Pulse color", pulse),
  example("Swing pulse", "Long–short cuts · 2:1 swing · Pulse color", {...pulse, groove:"swing"}),
  example("Dotted pulse", "One cut every 1½ beats · Pulse color", {...pulse, groove:"dotted"}),
  example("Vocal stutter", "Vocal hits · four eighth-note repeats", {trigger:"midi-vocals", pattern:"eighth"}),
  example("Dotted · 2 min", "Scored run · 24 fps · 2,880 regular ticks", {...pulse, groove:"dotted", duration:"120"}),
  example("Rotating grooves", "Straight, swing and dotted in six-beat blocks", {...pulse, groove:"varied"}),
  example("Rack rotation", "Next deck every second · constant speed", {mode:"remap",view:"rack"}),
  example("Clean cuts", "Switch on triggers · continuous source motion", {}),
  example("Bass doubles", "Bass note-ons · two repeats", {trigger:"midi-bass",pattern:"stutter2"}),
  example("Synth ratchets", "Synth energy sets repeat count", {trigger:"midi-synth",pattern:"sixteenth", repeats:"dynamic"}),
  example("Drum bursts", "Drum onsets · eight repeats · half density", {trigger:"drums-onsets",pattern:"stutter8",density:"50"}),
  example("Phrase breaks", "Vocal phrase starts · continuous motion", {trigger:"vocals-activity"}),
  example("Low band", "Low frequencies · quarter notes · swing", {trigger:"fft-low",pattern:"quarter",groove:"swing"}),
  example("Smash", "Quarter speed to 4× · MIDI triggers", {mode:"remap",speed:"speed-smash",pattern:"midi-stems"}),
  example("Mix pulse", "Mix onsets · stem repeats · Pulse color", {trigger:"mix-onsets",pattern:"midi-stems","fx-workload":"pulse-v1"}),
];
