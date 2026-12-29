#!/usr/bin/env node
/**
 * Validation script: tests click behavior, filter accumulation, and race
 * conditions via the sg-cli sidecar and Puppeteer frontend.
 *
 * Requirements: sg-cli on port 9877, Vite on port 5173
 */
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { repoDefaults } from "./loadDefaults.mjs";

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const puppeteer = require(join(root, "frontend/node_modules/puppeteer"));

const SIDECAR = `http://127.0.0.1:${repoDefaults.cliDevPort}`;
const DEV_URL = "http://localhost:5173/?mock-tauri=1";

let passed = 0;
let failed = 0;

function assert(cond, label) {
  if (cond) {
    console.log(`  PASS: ${label}`);
    passed++;
  } else {
    console.error(`  FAIL: ${label}`);
    failed++;
  }
}

async function sidecarInvoke(cmd, args = {}) {
  const res = await fetch(`${SIDECAR}/api/invoke`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ cmd, args }),
  });
  const body = await res.json();
  if (!res.ok || body.error) throw new Error(body.error ?? `HTTP ${res.status}`);
  return body.result;
}

// --- Sidecar tests (Rust state only) ---
async function testSidecar() {
  console.log("\n=== SIDECAR: Rust state tests ===\n");

  // Reset to clean state
  await sidecarInvoke("click_background");
  await sidecarInvoke("set_filters", {
    filters: { search: "", keys: [], types: [], bpmMin: 0, bpmMax: 300, custom: [], hierarchyTagIds: [], sessionId: null },
  });

  // 1. Baseline snapshot
  const baseline = await sidecarInvoke("get_graph_snapshot");
  const baselineNodes = baseline.nodes.length;
  const baselineGen = baseline.graphGeneration;
  assert(baselineNodes > 0, `baseline has ${baselineNodes} nodes`);
  assert(baseline.selection.selectedId === null, "no initial selection");
  console.log(`  (baseline: ${baselineNodes} nodes, ${baseline.links.length} links, gen=${baselineGen})`);

  // 2. Click a node: nodes preserved, generation unchanged
  const nodeId = baseline.nodes[0].id;
  const click1 = await sidecarInvoke("click_node", { id: nodeId });
  const c1snap = click1.snapshot;
  assert(c1snap.nodes.length === baselineNodes, `click preserved all ${baselineNodes} nodes`);
  assert(c1snap.graphGeneration === baselineGen, `generation unchanged after click (${c1snap.graphGeneration})`);
  assert(c1snap.selection.selectedId === nodeId, `selected node ${nodeId}`);
  assert(c1snap.similarNeighbors.length > 0, `found ${c1snap.similarNeighbors.length} similar neighbors`);
  const extraLinks = c1snap.links.length - baseline.links.length;
  assert(extraLinks === c1snap.similarNeighbors.length, `added ${extraLinks} similarity links (matches neighbor count)`);

  // 3. Click background: selection cleared
  const bg = await sidecarInvoke("click_background");
  assert(bg.selection.selectedId === null, "background click clears selection");
  assert(bg.nodes.length === baselineNodes, `nodes preserved after background click`);
  assert(bg.links.length === baseline.links.length, "similarity links removed");
  assert(bg.graphGeneration === baselineGen, "generation unchanged after background click");

  // 4. Rapid sequential clicks: state is consistent
  const ids = baseline.nodes.slice(0, 5).map((n) => n.id);
  for (const id of ids) {
    await sidecarInvoke("click_node", { id });
  }
  const afterRapid = await sidecarInvoke("get_graph_snapshot");
  assert(afterRapid.nodes.length === baselineNodes, `rapid clicks: all ${baselineNodes} nodes preserved`);
  assert(afterRapid.selection.selectedId === ids[ids.length - 1], `rapid clicks: last click wins (${ids[ids.length - 1]})`);
  assert(afterRapid.graphGeneration === baselineGen, "rapid clicks: no generation change");

  // 5. Concurrent clicks
  await sidecarInvoke("click_background");
  const concurrent = await Promise.all(
    ids.slice(0, 3).map((id) => sidecarInvoke("click_node", { id })),
  );
  for (const c of concurrent) {
    assert(c.snapshot.nodes.length === baselineNodes, `concurrent: all nodes in response`);
  }
  const finalState = await sidecarInvoke("get_graph_snapshot");
  assert(finalState.nodes.length === baselineNodes, "concurrent: final state has all nodes");

  // 6. Filter accumulation: add one filter, then another
  await sidecarInvoke("click_background");
  const hierNodes = baseline.hierarchyNodes.filter((n) => n.dimension === "genre");
  if (hierNodes.length >= 2) {
    const tag1 = hierNodes[0].id;
    const tag2 = hierNodes[1].id;
    const f1 = await sidecarInvoke("set_filters", {
      filters: { ...baseline.filters, hierarchyTagIds: [tag1] },
    });
    console.log(`  (filter [${tag1}]: ${f1.nodes.length} nodes, gen=${f1.graphGeneration})`);
    assert(f1.graphGeneration > baselineGen, "filter changed generation");

    const f2 = await sidecarInvoke("set_filters", {
      filters: { ...baseline.filters, hierarchyTagIds: [tag1, tag2] },
    });
    console.log(`  (filter [${tag1}, ${tag2}]: ${f2.nodes.length} nodes, gen=${f2.graphGeneration})`);
    assert(f2.nodes.length >= f1.nodes.length, "adding second tag includes at least as many nodes");
    assert(f2.graphGeneration > f1.graphGeneration, "second filter increments generation");

    // Reset
    await sidecarInvoke("set_filters", {
      filters: { ...baseline.filters, hierarchyTagIds: [] },
    });
  } else {
    console.log("  SKIP: not enough hierarchy nodes for multi-filter test");
  }

  // 7. Click after filter: nodes stay correct
  const filtered = await sidecarInvoke("set_filters", {
    filters: { ...baseline.filters, hierarchyTagIds: hierNodes.length > 0 ? [hierNodes[0].id] : [] },
  });
  const filteredCount = filtered.nodes.length;
  if (filteredCount > 0) {
    const fNodeId = filtered.nodes[0].id;
    const fClick = await sidecarInvoke("click_node", { id: fNodeId });
    assert(fClick.snapshot.nodes.length === filteredCount, `click in filtered view: ${filteredCount} nodes preserved`);
    assert(fClick.snapshot.graphGeneration === filtered.graphGeneration, "click in filtered view: generation unchanged");
  }

  // Reset to clean
  await sidecarInvoke("click_background");
  await sidecarInvoke("set_filters", {
    filters: { ...baseline.filters, hierarchyTagIds: [] },
  });
}

// --- Puppeteer tests (frontend integration) ---
async function testFrontend() {
  console.log("\n=== FRONTEND: Puppeteer integration tests ===\n");

  const browser = await puppeteer.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--enable-webgl"],
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1400, height: 900 });
    await page.goto(DEV_URL, { waitUntil: "networkidle0", timeout: 120000 });

    // Wait for graph to load
    await page.waitForFunction(
      () => {
        const p = window.__SAMPLEGRAPH_PERF__;
        return p && p.nodeCount > 0;
      },
      { timeout: 120000 },
    );
    await page.waitForFunction(() => Boolean(window.__SAMPLEGRAPH_DEV__), { timeout: 30000 });

    // 1. Initial state
    const initial = await page.evaluate(() => window.__SAMPLEGRAPH_DEV__?.getSnapshot(false));
    assert(initial.nodeCount > 0, `frontend loaded ${initial.nodeCount} nodes`);
    assert(initial.selectedId === null, "no initial selection");
    console.log(`  (frontend: ${initial.nodeCount} nodes, gen=${initial.graphGeneration})`);

    // 2. Click node via devApi
    const nodeId = await page.evaluate(async () => {
      const snap = await window.__SAMPLEGRAPH_DEV__?.getSnapshot(true);
      return snap.nodes[0].id;
    });

    const clickResult = await page.evaluate(async (id) => {
      const r = await window.__SAMPLEGRAPH_DEV__?.clickNode(id);
      // small delay for React state to settle
      await new Promise((r) => setTimeout(r, 300));
      return r;
    }, nodeId);
    assert(clickResult?.snapshot?.nodes?.length > 0, `click returned snapshot with nodes`);

    // 3. Check that graph still has nodes after click (via perf stats)
    const afterClick = await page.evaluate(() => {
      const p = window.__SAMPLEGRAPH_PERF__;
      return { nodeCount: p?.nodeCount ?? 0 };
    });
    assert(afterClick.nodeCount > 0, `graph still has ${afterClick.nodeCount} nodes after click`);
    assert(afterClick.nodeCount === initial.nodeCount, `node count preserved: ${afterClick.nodeCount} === ${initial.nodeCount}`);

    // 4. Verify no nodes at (0,0,0) in the 3D scene
    const zeroNodes = await page.evaluate(() => {
      const graphApi = window.__SAMPLEGRAPH_GRAPH__?.();
      if (!graphApi) return -1;
      const data = graphApi.graphData?.() ?? { nodes: [] };
      let zeros = 0;
      for (const n of data.nodes) {
        if (n.x === 0 && n.y === 0 && n.z === 0) zeros++;
      }
      return zeros;
    });
    if (zeroNodes >= 0) {
      assert(zeroNodes < afterClick.nodeCount * 0.1, `fewer than 10% nodes at origin (${zeroNodes}/${afterClick.nodeCount})`);
    } else {
      console.log("  SKIP: graphApi not accessible for position check");
    }

    // 5. Test that filters still work after click
    const colorChanged = await page.evaluate(async () => {
      const before = await window.__SAMPLEGRAPH_DEV__?.getSnapshot(false);
      await window.__SAMPLEGRAPH_DEV__?.setColorBy("key");
      const after = await window.__SAMPLEGRAPH_DEV__?.getSnapshot(false);
      return { beforeColor: before.colorBy, afterColor: after.colorBy, nodesAfter: after.nodeCount };
    });
    assert(colorChanged.afterColor === "key", "color changed to 'key' after click");
    assert(colorChanged.nodesAfter > 0, `nodes preserved after color change: ${colorChanged.nodesAfter}`);

    // 6. Set layout to projection and back
    const layoutResult = await page.evaluate(async () => {
      await window.__SAMPLEGRAPH_DEV__?.setLayoutMode("projection");
      await new Promise((r) => setTimeout(r, 500));
      const proj = await window.__SAMPLEGRAPH_DEV__?.getSnapshot(false);
      await window.__SAMPLEGRAPH_DEV__?.setLayoutMode("force");
      await new Promise((r) => setTimeout(r, 500));
      const force = await window.__SAMPLEGRAPH_DEV__?.getSnapshot(false);
      return { projNodes: proj.nodeCount, projLayout: proj.layoutMode, forceNodes: force.nodeCount, forceLayout: force.layoutMode };
    });
    assert(layoutResult.projNodes > 0, `projection mode: ${layoutResult.projNodes} nodes`);
    assert(layoutResult.projLayout === "projection", "projection layout mode set");
    assert(layoutResult.forceNodes > 0, `force mode restored: ${layoutResult.forceNodes} nodes`);

    // 7. Rapid filter changes (race condition test)
    const raceResult = await page.evaluate(async () => {
      const dev = window.__SAMPLEGRAPH_DEV__;
      if (!dev) return { error: "no dev api" };
      // Reset to baseline
      await dev.setColorBy("genre");
      const baseline = await dev.getSnapshot(false);

      // Fire 5 rapid color changes -- only the last should stick
      dev.setColorBy("key");     // fire-and-forget
      dev.setColorBy("genre");   // fire-and-forget
      dev.setColorBy("key");     // fire-and-forget
      dev.setColorBy("genre");   // fire-and-forget
      const final = await dev.setColorBy("bpm"); // await last one

      // Give React a beat to settle
      await new Promise((r) => setTimeout(r, 300));
      const snap = await dev.getSnapshot(false);
      return {
        baselineColor: baseline.colorBy,
        finalColor: snap.colorBy,
        nodeCount: snap.nodeCount,
        baselineNodes: baseline.nodeCount,
      };
    });
    if (raceResult.error) {
      console.log(`  SKIP: ${raceResult.error}`);
    } else {
      assert(raceResult.finalColor === "bpm", `rapid color changes: last-wins (got ${raceResult.finalColor})`);
      assert(raceResult.nodeCount === raceResult.baselineNodes, `rapid changes: nodes preserved (${raceResult.nodeCount})`);
    }

    // 8. Click + filter interleaved
    const interleaved = await page.evaluate(async () => {
      const dev = window.__SAMPLEGRAPH_DEV__;
      if (!dev) return { error: "no dev api" };
      const snap = await dev.getSnapshot(true);
      const nodeId = snap.nodes[0]?.id;
      if (!nodeId) return { error: "no nodes" };

      // Click a node, then immediately change color
      dev.clickNode(nodeId);
      const colorSnap = await dev.setColorBy("genre");
      await new Promise((r) => setTimeout(r, 300));
      const final = await dev.getSnapshot(false);
      return { nodeCount: final.nodeCount, colorBy: final.colorBy };
    });
    if (interleaved.error) {
      console.log(`  SKIP: ${interleaved.error}`);
    } else {
      assert(interleaved.nodeCount > 0, `interleaved: nodes preserved (${interleaved.nodeCount})`);
      assert(interleaved.colorBy === "genre", `interleaved: color applied correctly`);
    }

    // 9. IPC timing
    const perf = await page.evaluate(() => window.__SAMPLEGRAPH_DEV__?.perf());
    if (perf?.bridge?.recent) {
      console.log("\n  IPC timing (recent):");
      for (const entry of perf.bridge.recent) {
        console.log(`    ${entry.command}: ${entry.ms.toFixed(1)}ms`);
      }
    }
  } finally {
    await browser.close();
  }
}

async function main() {
  try {
    await testSidecar();
    await testFrontend();
  } catch (e) {
    console.error("\nFATAL:", e);
    failed++;
  }

  console.log(`\n=== RESULTS: ${passed} passed, ${failed} failed ===\n`);
  process.exit(failed > 0 ? 1 : 0);
}

main();
