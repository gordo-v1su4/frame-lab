// bun scripts/verify-rack.mjs <Beatsmaxxer svelte folder> [local benchmark URL]
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { mkdir } from "node:fs/promises";

const [, , root, url = "http://127.0.0.1:5194/benchmark"] = process.argv;
assert(root && ["127.0.0.1", "localhost"].includes(new URL(url).hostname));
const { chromium } = await import(Bun.resolveSync("playwright", resolve(root)));
const clips = await Bun.file(resolve(root, "src/lib/studio/selects.json")).json();
assert.equal(clips.length, 12);
assert.equal(new Set(clips.map(c => c.sha256)).size, 12);
const files = clips.map(c => resolve(root, ".artifacts/music-video/prepared", c.name));
const duration=Number(process.env.RACK_SECONDS??30);
assert([30,120].includes(duration),"Use the 30 s preview or the two-minute scored run");
const output = duration===30?".scratch/rack":".scratch/rack-120";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: false,
  args: ["--start-maximized"] });
try {
  const page = await browser.newPage({ viewport: null });
  await page.bringToFront();
  const errors = [];
  page.on("pageerror", e => { errors.push(e.message); console.error(e.message); });
  page.on("console", m => {
    if (/validation error|device lost|uncaptured error/i.test(m.text())) errors.push(m.text());
  });
  const scenarios=process.env.RACK_GROOVES
    ? ["straight","swing","dotted"].map(groove=>[12,"remap","beat",groove])
    : [[12,"remap","rack"], [12,"cuts","switch"], [3,"remap","rack"]];
  let performed=0;
  for (const [count, mode, view, groove] of scenarios) {
    const name = [count,mode,view,groove].filter(Boolean).join("-");
    if (process.env.RACK_CASE && name !== process.env.RACK_CASE) continue;
    performed++;
    await page.goto(url + "?lab&duration="+duration+"&volume=0.25");
    await page.waitForFunction(() => document.querySelector("#status")?.textContent.includes("Ready."));
    const gpu = await page.evaluate(async () => {
      const { info } = await navigator.gpu.requestAdapter();
      return [info.vendor, info.architecture, info.isFallbackAdapter];
    });
    console.log(name, browser.version(), gpu);
    assert(gpu[0] && gpu[1] && !gpu[2] && !/swiftshader|software|llvmpipe/i.test(gpu.join(" ")));
    await page.click("#media-summary");
    const started = performance.now();
    await page.setInputFiles("#local-videos", files.slice(0, count));
    await page.waitForFunction(() => document.querySelector("#status").textContent.includes("videos ready"));
    assert.equal(await page.inputValue("#count"), String(count));
    await page.click("#rack-preset");
    assert.equal(await page.inputValue("#view"), "rack");
    assert.equal(await page.inputValue("#duration"), String(duration));
    assert.equal(await page.inputValue("#mode"), "remap");
    if (count === 12) assert.equal(await page.inputValue("#budget"), "24576");
    if(groove){
      await page.selectOption("#view",view);
      await page.selectOption("#groove",groove);
      await page.selectOption("#speed","speed-ramp");
      await page.selectOption("#fx-workload","pulse-v1");
    }
    if (mode === "cuts") {
      await page.selectOption("#mode", mode);
      await page.selectOption("#view", view);
      const advanced = page.locator('details').filter({has: page.locator('#budget')});
      if (!await page.isVisible("#budget")) await advanced.locator("summary").first().click();
      await page.selectOption("#budget", "24576");
      await advanced.locator("summary").first().click();
    }
    await page.evaluate(() => {
      window.lostFocus = false;
      window.addEventListener("blur", () => { window.lostFocus = true; });
      if (document.visibilityState !== "visible" || !document.hasFocus()) throw Error("Visible foreground required");
    });
    const saved = page.waitForResponse(r => r.request().method() === "POST" &&
      r.url().endsWith("/benchmark-results"), {timeout: (duration+120)*1000});
    await page.click("#play");
    await page.locator("#screen").evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
    await page.waitForFunction(() => document.querySelector("#status").textContent.startsWith("Playing ") ||
      !document.querySelector("#play").disabled, null, {timeout: 90000});
    console.log(await page.textContent("#status"), Math.round(performance.now()-started), "ms from import");
    assert(await page.locator("body.lab-playing").count());
    // Keep screenshots and any scroll/layout work out of the measured loop.
    if(process.env.RACK_CAPTURE_PLAYING){
      await page.waitForTimeout(3200);
      await page.screenshot({ path: output + "/" + name + "-playing.png" });
    }
    const response = await saved;
    assert(response.ok(), String(response.status()));
    const { saved: file } = await response.json();
    const report = response.request().postDataJSON();
    const { rack, decks, programCuts } = report;
    const summary = { file, gpu, version: browser.version(), rack, decks, programCuts,
      readyMs: report.allDecksReadyMs, bytes: report.peakApplicationCacheBytes,
      stalls: report.mainLoopStallsOver100ms, displayMs: report.displayIntervalMs, errors };
    await Bun.write(output + "/" + name + ".json", JSON.stringify(summary, null, 2));
    console.log(file, rack.allCorrect, "/", rack.submissions, "PGM", rack.slots.map(s => s.selectedCorrect),
      "missed", rack.missedSelections, "late", rack.lateSelections, "skipped", rack.skippedTicks);
    await page.waitForFunction(() => !document.querySelector("#play").disabled);
    await page.screenshot({ path: output + "/" + name + "-summary.png", fullPage: true });
    assert.equal(await page.locator("#decks > div").count(), count);
    assert((await page.textContent("#deck-0")).includes("Missing"));
    assert(await page.evaluate(() => !window.lostFocus && document.visibilityState === "visible" && document.hasFocus()));
    assert.deepEqual(errors, []);
    assert(report.completed && !report.invalid.length && report.backend === "gpu-bank");
    assert.deepEqual(report.clips.map(c => c.sha256), clips.slice(0, count).map(c => c.sha256));
    assert.equal(report.distinctVideos, count);
    assert.equal(rack.slots.length, count);
    assert.equal(report.gpuRenderer.renderSamples, rack.submissions);
    assert(rack.allCorrect > 0 && decks.every(d => d.presentationUpdates > 0 && d.stats.residentFrames > 0));
    if (view === "rack"||groove) assert(rack.slots.every(s => s.selectedCorrect > 0));
    if(groove){
      assert.equal(report.groove,groove);
      assert.equal(report.programView,view);
      const cuts=duration===30?[63,42]:[250,167];
      assert.equal(programCuts.length,cuts[groove==="dotted"?1:0]);
      assert.equal(rack.missedSelections,0);
      for(const [i,r] of programCuts.entries()){
        assert.equal(r.beat,i);
        assert.equal(r.deck,i%count);
        assert(r.submitted>=r.selectedAt&&r.selectedAt>=r.scheduled);
      }
    }
    if (rack.allCorrect !== rack.submissions || rack.skippedTicks || rack.missedSelections ||
        (mode==="remap" && rack.lateSelections) || rack.unreadySelections || report.mainLoopStallsOver100ms) process.exitCode = 1;
    if (!await page.isVisible("#use-fixtures")) await page.click("#media-summary");
    await page.click("#use-fixtures");
    assert.equal(await page.inputValue("#count"), "8");
  }
  assert(performed > 0,"No matching rack cases");
} finally {
  await browser.close();
}
