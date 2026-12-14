import { expect, test } from "bun:test";
import { validateCatalog } from "./redline";
import { examples } from "./examples";
import { patterns } from "./schedule";

const songHash = "a".repeat(64);
function fixture() {
  return {
    id: "redline-complete-v1",
    song: { name: "Redline", size: 1, sha256: songHash, path: "/demo-media/" + songHash + ".mp3" },
    clips: Array.from({length:10}, (_, i) => {
      const sha256 = String(i).repeat(64);
      return {name: "Clip " + i, size: 100, sha256, path: "/demo-media/" + sha256 + ".mp4"};
    }),
  };
}
test("public project requires matching song, ten distinct clips and content-addressed paths", () => {
  const catalog = fixture();
  expect(validateCatalog(catalog, songHash)).toBe(catalog);
  expect(() => validateCatalog(catalog, "wrong")).toThrow();
  catalog.clips[0] = catalog.clips[1];
  expect(() => validateCatalog(catalog, songHash)).toThrow();
  const changed = fixture();
  changed.clips[0].path = "/other/file.mp4";
  expect(() => validateCatalog(changed, songHash)).toThrow();
});
test("public presets use real patterns and preserve the measured pulse settings", () => {
  expect(new Set(examples.map(e => e.name)).size).toBe(15);
  for (const {settings} of examples) {
    expect(patterns).toContain(settings.pattern);
    expect(patterns).toContain(settings.speed);
    expect(settings).not.toHaveProperty("count");
  }
  for (const [index, groove] of ["straight","swing","dotted"].entries()) {
    expect(examples[index].settings).toMatchObject({
      groove, view:"beat", mode:"remap", speed:"speed-ramp", seed:"42", trigger:"midi",
      "fx-workload":"pulse-v1", "fx-immediates":"off", "fx-shared-bindings":"off",
    });
  }
  expect(examples[4].settings).toEqual({...examples[2].settings, duration:"120"});
});
