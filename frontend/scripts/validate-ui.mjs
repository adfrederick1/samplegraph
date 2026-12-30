import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import puppeteer from "puppeteer";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const baselinePath = join(root, "tmp-perf-baseline.json");
const latestPath = join(root, "tmp-perf-latest.json");
const comparisonPath = join(root, "tmp-perf-comparison.json");

function delta(a, b) {
  if (a == null || b == null) return null;
  return Math.round((b - a) * 10) / 10;
}

function compareMetrics(baseline, latest) {
  const keys = ["fps", "drawCalls", "triangles", "warmupMs", "geometries", "textures"];
  const rows = {};
  for (const k of keys) {
    const b = baseline[k];
    const l = latest[k];
    rows[k] = {
      baseline: b,
      latest: l,
      delta: typeof b === "number" && typeof l === "number" ? delta(b, l) : null,
      improved:
        k === "fps"
          ? l > b
          : k === "warmupMs"
            ? l < b
            : typeof b === "number" && typeof l === "number"
              ? l < b
              : null,
    };
  }
  return rows;
}

const browser = await puppeteer.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--enable-webgl"],
});
const page = await browser.newPage();
await page.setViewport({ width: 1400, height: 900 });

const errors = [];
const logs = [];
page.on("console", (msg) => logs.push(`[${msg.type()}] ${msg.text()}`));
page.on("pageerror", (err) => errors.push(String(err)));

const loadStart = performance.now();
await page.goto("http://localhost:5173/", { waitUntil: "networkidle0", timeout: 120000 });
await new Promise((r) => setTimeout(r, 10000));

const perf = await page.evaluate(async () => {
  const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
  let snap = window.__SAMPLEGRAPH_PERF__;
  for (let i = 0; i < 15 && (!snap || snap.fps === 0); i++) {
    await sleep(1000);
    snap = window.__SAMPLEGRAPH_PERF__;
  }

  let rendererSample = null;
  const api = window.__SAMPLEGRAPH_GRAPH__?.();
  if (api) {
    try {
      api.resumeAnimation();
    } catch {
      /* ignore */
    }
    for (let i = 0; i < 20; i++) {
      api.refresh();
      await sleep(50);
    }
    const info = api.renderer().info;
    rendererSample = {
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
    };
  }

  const overlay = document.querySelector("[data-perf-overlay]");
  const drawText = document.querySelector("[data-perf-draw-calls]")?.textContent ?? "";
  const triText = document.querySelector("[data-perf-triangles]")?.textContent ?? "";
  const warmupText = document.querySelector("[data-perf-warmup]")?.textContent ?? "";
  return {
    snapshot: snap ?? null,
    rendererSample,
    overlayPresent: !!overlay,
    overlayText: { drawText, triText, warmupText },
  };
});

await page.waitForFunction(
  () => window.__SAMPLEGRAPH_PROJECTION_READY__ === true,
  { timeout: 60000 },
);

const sonicClickStart = performance.now();
const clickedSonic = await page.evaluate(() => {
  const buttons = [...document.querySelectorAll("button")];
  const btn = buttons.find(
    (b) =>
      b.textContent?.trim() === "Sonic Similarity" ||
      b.textContent?.trim() === "Embedding",
  );
  if (!btn) return false;
  btn.click();
  return true;
});
let sonicSwitchMs = null;
if (clickedSonic) {
  await page.waitForFunction(
    () => {
      const p = window.__SAMPLEGRAPH_PERF__;
      return p && p.nodeCount > 0 && p.warmupMs != null;
    },
    { timeout: 30000 },
  );
  sonicSwitchMs = Math.round(performance.now() - sonicClickStart);
  await new Promise((r) => setTimeout(r, 1500));
  await page.screenshot({ path: join(root, "tmp-validate-projection.png") });
}

const canvas = await page.$("canvas");
if (canvas) {
  const box = await canvas.boundingBox();
  if (box) {
    await page.mouse.click(box.x + box.width * 0.52, box.y + box.height * 0.48);
    await new Promise((r) => setTimeout(r, 2500));
    await page.screenshot({ path: join(root, "tmp-validate-sparkle.png") });
  }
}

const state = await page.evaluate(() => {
  const canvas = document.querySelector("canvas");
  const status = document.querySelector(".graph-status")?.textContent ?? "";
  const stats = document.querySelector(".panel-left-stats .stat-value")?.textContent ?? "";
  const h2 = document.querySelector(".panel-left h2")?.textContent ?? "";
  return {
    hasCanvas: !!canvas,
    canvasW: canvas?.width ?? 0,
    canvasH: canvas?.height ?? 0,
    status,
    stats,
    h2,
  };
});

const shotPath = join(root, "tmp-validate.png");
await page.screenshot({ path: shotPath });

const mergedPerf =
  perf.snapshot && perf.rendererSample
    ? {
        ...perf.snapshot,
        drawCalls: Math.max(perf.snapshot.drawCalls, perf.rendererSample.drawCalls),
        triangles: Math.max(perf.snapshot.triangles, perf.rendererSample.triangles),
        geometries: Math.max(perf.snapshot.geometries, perf.rendererSample.geometries),
        textures: Math.max(perf.snapshot.textures, perf.rendererSample.textures),
      }
    : perf.snapshot ?? perf.rendererSample;

const latest = {
  capturedAt: new Date().toISOString(),
  pageLoadWaitMs: Math.round(performance.now() - loadStart),
  sonicLayoutSwitchMs: sonicSwitchMs,
  state,
  perf: mergedPerf,
  perfOverlayPresent: perf.overlayPresent,
};

writeFileSync(latestPath, JSON.stringify(latest, null, 2));

let comparison = null;
if (existsSync(baselinePath)) {
  const baseline = JSON.parse(readFileSync(baselinePath, "utf8"));
  if (baseline.perf && latest.perf) {
    comparison = {
      comparedAt: latest.capturedAt,
      metrics: compareMetrics(baseline.perf, latest.perf),
      sonicLayoutSwitchMs: {
        baseline: baseline.sonicLayoutSwitchMs,
        latest: latest.sonicLayoutSwitchMs,
        delta: delta(baseline.sonicLayoutSwitchMs, latest.sonicLayoutSwitchMs),
      },
    };
    writeFileSync(comparisonPath, JSON.stringify(comparison, null, 2));
  }
} else if (process.env.PERF_BASELINE === "1" && latest.perf) {
  writeFileSync(baselinePath, JSON.stringify(latest, null, 2));
  console.log("Wrote baseline:", baselinePath);
}

console.log("UI state:", JSON.stringify(state, null, 2));
console.log("Perf:", JSON.stringify(latest.perf, null, 2));
console.log("Screenshot:", shotPath);
console.log("Latest metrics:", latestPath);
if (comparison) {
  console.log("Comparison vs baseline:", JSON.stringify(comparison, null, 2));
}
if (errors.length) {
  console.log("Page errors:");
  errors.forEach((e) => console.log(e));
}
const noisy = logs.filter((l) => !l.includes("Autofill"));
if (noisy.length) {
  console.log("Console:", noisy.slice(0, 20).join("\n"));
}

await browser.close();
const ok = state.hasCanvas && state.h2 === "SampleGraph" && latest.perf != null;
process.exit(ok ? 0 : 1);