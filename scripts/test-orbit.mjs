#!/usr/bin/env node
/**
 * test-orbit.mjs -- Tests 3D orbit (camera drag) before and after clicking a
 * node, using Puppeteer's real mouse input (CDP Input.dispatchMouseEvent).
 *
 * Requires: sg-cli on :9877, Vite on the port in SAMPLEGRAPH_DEV_URL.
 */
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const puppeteer = require(join(root, "frontend/node_modules/puppeteer"));

const DEV_URL =
  process.env.SAMPLEGRAPH_DEV_URL ?? "http://localhost:5174/?mock-tauri=1";

let passed = 0;
let failed = 0;

function assert(cond, label, detail) {
  if (cond) {
    console.log(`  PASS: ${label}`);
    passed++;
  } else {
    console.error(`  FAIL: ${label}${detail ? " -- " + detail : ""}`);
    failed++;
  }
}

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

/** Get the camera position from the ForceGraph ref. */
async function getCameraPos(page) {
  return page.evaluate(() => {
    const g = window.__SAMPLEGRAPH_GRAPH__?.();
    if (!g) return null;
    const cam = g.camera();
    return {
      x: cam.position.x,
      y: cam.position.y,
      z: cam.position.z,
    };
  });
}

/** Get controls state. */
async function getControlsState(page) {
  return page.evaluate(() => {
    const g = window.__SAMPLEGRAPH_GRAPH__?.();
    if (!g) return null;
    const c = g.controls();
    return {
      enabled: c.enabled,
      noRotate: c.noRotate,
      noPan: c.noPan,
      noZoom: c.noZoom,
      type: c.constructor.name,
    };
  });
}

/** Simulate a mouse drag on the page using Puppeteer's real mouse. */
async function mouseDrag(page, startX, startY, endX, endY, steps = 10) {
  await page.mouse.move(startX, startY);
  await page.mouse.down({ button: "left" });
  for (let i = 1; i <= steps; i++) {
    const x = startX + ((endX - startX) * i) / steps;
    const y = startY + ((endY - startY) * i) / steps;
    await page.mouse.move(x, y);
    await sleep(16); // ~60fps
  }
  await page.mouse.up({ button: "left" });
}

async function main() {
  console.log("\n=== ORBIT / DRAG TEST ===\n");
  console.log(`URL: ${DEV_URL}\n`);

  const headless = !process.argv.includes("--visible");
  const browser = await puppeteer.launch({
    headless,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--enable-webgl",
      "--use-gl=swiftshader",
      "--enable-unsafe-swiftshader",
      "--disable-gpu-sandbox",
    ],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1400, height: 900 });
    await page.goto(DEV_URL, { waitUntil: "load", timeout: 60000 });

    // Wait for graph to load
    await page.waitForFunction(
      () => {
        const p = window.__SAMPLEGRAPH_PERF__;
        return p && p.nodeCount > 0;
      },
      { timeout: 120000 },
    );
    await page.waitForFunction(
      () => Boolean(window.__SAMPLEGRAPH_DEV__),
      { timeout: 30000 },
    );

    // Wait for camera animation to complete (the ForceGraphView useEffect
    // schedules cameraPosition after 300ms with 2000ms duration).
    await sleep(4000);

    // Wait for camera to actually move from origin
    await page.waitForFunction(
      () => {
        const g = window.__SAMPLEGRAPH_GRAPH__?.();
        if (!g) return false;
        const cam = g.camera();
        // Camera should have moved from (0,0,z) to roughly (300,150,300)
        return Math.abs(cam.position.x) > 10 || Math.abs(cam.position.y) > 10;
      },
      { timeout: 15000 },
    ).catch(() => {
      console.log("  WARN: Camera did not animate to target position within 15s");
    });

    // Extra settle time
    await sleep(1000);

    const initControls = await getControlsState(page);
    console.log("  Controls type:", initControls?.type);
    console.log("  Controls enabled:", initControls?.enabled);
    console.log("  Controls noRotate:", initControls?.noRotate);

    // ---- TEST 1: Orbit before any click ----
    console.log("\n--- Test 1: Orbit BEFORE clicking a node ---");
    const cam1Before = await getCameraPos(page);
    console.log(`  Camera before: (${cam1Before.x.toFixed(1)}, ${cam1Before.y.toFixed(1)}, ${cam1Before.z.toFixed(1)})`);

    // Drag from center of canvas: (700, 450) -> (900, 350)
    await mouseDrag(page, 700, 450, 900, 350, 20);
    await sleep(500);

    const cam1After = await getCameraPos(page);
    console.log(`  Camera after:  (${cam1After.x.toFixed(1)}, ${cam1After.y.toFixed(1)}, ${cam1After.z.toFixed(1)})`);

    const dist1 = Math.sqrt(
      (cam1After.x - cam1Before.x) ** 2 +
      (cam1After.y - cam1Before.y) ** 2 +
      (cam1After.z - cam1Before.z) ** 2,
    );
    console.log(`  Camera movement: ${dist1.toFixed(2)}`);
    assert(dist1 > 1, "orbit works before click", `dist=${dist1.toFixed(2)}`);

    const ctrl1 = await getControlsState(page);
    console.log(`  Controls enabled after drag: ${ctrl1?.enabled}`);

    // ---- TEST 2: Click a node via devApi (programmatic) ----
    console.log("\n--- Test 2: Click node via devApi ---");
    const clickResult = await page.evaluate(async () => {
      const dev = window.__SAMPLEGRAPH_DEV__;
      const snap = await dev.getSnapshot(true);
      const nodeId = snap.nodes[42].id;
      const r = await dev.clickNode(nodeId);
      return {
        nodeId,
        action: r.action,
        selectedId: r.snapshot.selection.selectedId,
        similarCount: r.snapshot.similarNeighbors.length,
      };
    });
    console.log(`  Clicked node ${clickResult.nodeId}: ${clickResult.action}, similarNeighbors=${clickResult.similarCount}`);
    await sleep(2000); // Wait for sparkle links to update displayGraphData

    const ctrlAfterClick = await getControlsState(page);
    console.log(`  Controls enabled after click: ${ctrlAfterClick?.enabled}`);

    // ---- TEST 3: Orbit AFTER programmatic click ----
    console.log("\n--- Test 3: Orbit AFTER programmatic click ---");
    const cam2Before = await getCameraPos(page);
    console.log(`  Camera before: (${cam2Before.x.toFixed(1)}, ${cam2Before.y.toFixed(1)}, ${cam2Before.z.toFixed(1)})`);

    await mouseDrag(page, 700, 450, 500, 550, 20);
    await sleep(500);

    const cam2After = await getCameraPos(page);
    console.log(`  Camera after:  (${cam2After.x.toFixed(1)}, ${cam2After.y.toFixed(1)}, ${cam2After.z.toFixed(1)})`);

    const dist2 = Math.sqrt(
      (cam2After.x - cam2Before.x) ** 2 +
      (cam2After.y - cam2Before.y) ** 2 +
      (cam2After.z - cam2Before.z) ** 2,
    );
    console.log(`  Camera movement: ${dist2.toFixed(2)}`);
    assert(dist2 > 1, "orbit works after programmatic click", `dist=${dist2.toFixed(2)}`);

    // ---- TEST 4: Real mouse click on a node mesh ----
    console.log("\n--- Test 4: Real mouse click on a node (via canvas) ---");
    // Find a node's screen position to click on
    const nodeScreenPos = await page.evaluate(() => {
      const g = window.__SAMPLEGRAPH_GRAPH__();
      const cam = g.camera();
      const renderer = g.renderer();
      const w = renderer.domElement.clientWidth;
      const h = renderer.domElement.clientHeight;
      // Find a node with a valid position
      const data = g.scene().children;
      for (const child of data) {
        if (child.isGroup) {
          for (const mesh of child.children) {
            if (mesh.isMesh && mesh.position.length() > 10) {
              const pos = mesh.position.clone().project(cam);
              const sx = ((pos.x + 1) / 2) * w;
              const sy = ((-pos.y + 1) / 2) * h;
              if (sx > 100 && sx < w - 100 && sy > 100 && sy < h - 100 && pos.z < 1) {
                return { x: Math.round(sx), y: Math.round(sy) };
              }
            }
          }
        }
      }
      return null;
    });

    if (nodeScreenPos) {
      console.log(`  Clicking at (${nodeScreenPos.x}, ${nodeScreenPos.y})`);

      // First, Escape to clear any selection
      await page.keyboard.press("Escape");
      await sleep(300);

      const ctrlBeforeRealClick = await getControlsState(page);
      console.log(`  Controls enabled before real click: ${ctrlBeforeRealClick?.enabled}`);

      // Click on the node
      await page.mouse.click(nodeScreenPos.x, nodeScreenPos.y);
      await sleep(2000);

      const ctrlAfterRealClick = await getControlsState(page);
      console.log(`  Controls enabled after real click: ${ctrlAfterRealClick?.enabled}`);
      assert(
        ctrlAfterRealClick?.enabled !== false,
        "controls not stuck disabled after real click",
        `enabled=${ctrlAfterRealClick?.enabled}`,
      );

      // ---- TEST 5: Orbit AFTER real mouse click on node ----
      console.log("\n--- Test 5: Orbit AFTER real mouse click on node ---");

      // Deep diagnostics: check the internal state of TrackballControls
      const diagBefore = await page.evaluate(() => {
        const g = window.__SAMPLEGRAPH_GRAPH__();
        const c = g.controls();
        const canvas = g.renderer().domElement;
        return {
          enabled: c.enabled,
          noRotate: c.noRotate,
          noPan: c.noPan,
          noZoom: c.noZoom,
          state: c.state,
          domElement: c.domElement === canvas,
          domElementTag: c.domElement?.tagName,
          hasPointerDownListener: true, // can't easily check
          screenWidth: c.screen?.width,
          screenHeight: c.screen?.height,
          canvasWidth: canvas.clientWidth,
          canvasHeight: canvas.clientHeight,
        };
      });
      console.log("  TrackballControls state:", JSON.stringify(diagBefore, null, 4));

      const cam3Before = await getCameraPos(page);
      console.log(`  Camera before: (${cam3Before.x.toFixed(1)}, ${cam3Before.y.toFixed(1)}, ${cam3Before.z.toFixed(1)})`);

      // Install temporary event monitor
      await page.evaluate(() => {
        const c = window.__SAMPLEGRAPH_GRAPH__().controls();
        window.__TC_LOG__ = [];
        const origRotate = c._rotateCamera?.bind(c);
        if (origRotate) {
          c._rotateCamera = function() {
            window.__TC_LOG__.push('rotateCamera called');
            return origRotate();
          };
        }
      });

      await mouseDrag(page, 700, 450, 850, 300, 20);
      await sleep(500);

      const tcLog = await page.evaluate(() => window.__TC_LOG__);
      console.log(`  TrackballControls _rotateCamera calls: ${tcLog?.length ?? 'N/A'}`);

      const cam3After = await getCameraPos(page);
      console.log(`  Camera after:  (${cam3After.x.toFixed(1)}, ${cam3After.y.toFixed(1)}, ${cam3After.z.toFixed(1)})`);

      const dist3 = Math.sqrt(
        (cam3After.x - cam3Before.x) ** 2 +
        (cam3After.y - cam3Before.y) ** 2 +
        (cam3After.z - cam3Before.z) ** 2,
      );
      console.log(`  Camera movement: ${dist3.toFixed(2)}`);

      // Check controls state after failed drag
      const diagAfter = await page.evaluate(() => {
        const g = window.__SAMPLEGRAPH_GRAPH__();
        const c = g.controls();
        return { enabled: c.enabled, state: c.state, noRotate: c.noRotate };
      });
      console.log("  Controls after drag:", JSON.stringify(diagAfter));

      assert(dist3 > 1, "orbit works after real mouse click on node", `dist=${dist3.toFixed(2)}`);

      // ---- TEST 6: Drag starting ON a node mesh ----
      console.log("\n--- Test 6: Drag starting ON a node mesh ---");
      const cam4Before = await getCameraPos(page);
      console.log(`  Drag from node at (${nodeScreenPos.x}, ${nodeScreenPos.y})`);

      // Drag starting from the node position
      await mouseDrag(
        page,
        nodeScreenPos.x,
        nodeScreenPos.y,
        nodeScreenPos.x + 150,
        nodeScreenPos.y - 100,
        20,
      );
      await sleep(500);

      const cam4After = await getCameraPos(page);
      const dist4 = Math.sqrt(
        (cam4After.x - cam4Before.x) ** 2 +
        (cam4After.y - cam4Before.y) ** 2 +
        (cam4After.z - cam4Before.z) ** 2,
      );
      console.log(`  Camera movement: ${dist4.toFixed(2)}`);
      // This SHOULD NOT orbit because DragControls intercepts node drags
      console.log(`  (Note: drag on node activates DragControls, camera may not move)`);

      const ctrl6 = await getControlsState(page);
      console.log(`  Controls enabled after node drag: ${ctrl6?.enabled}`);
      assert(
        ctrl6?.enabled !== false,
        "controls re-enabled after node drag ends",
        `enabled=${ctrl6?.enabled}`,
      );

      // ---- TEST 7: Orbit AFTER dragging a node ----
      console.log("\n--- Test 7: Orbit on empty space AFTER dragging a node ---");

      // Dump screen/controls state to understand the environment
      const diag7 = await page.evaluate(() => {
        const g = window.__SAMPLEGRAPH_GRAPH__();
        const c = g.controls();
        return {
          enabled: c.enabled,
          state: c.state,
          screenWidth: c.screen?.width,
          screenHeight: c.screen?.height,
          pointersLen: c._pointers?.length,
        };
      });
      console.log("  Controls state:", JSON.stringify(diag7));

      const cam5Before = await getCameraPos(page);

      // Use center of canvas (700, 450) to avoid hitting any overlay panels.
      // Previous coordinates (200, 100) were inside the left panel overlay.
      await mouseDrag(page, 700, 450, 500, 300, 20);
      await sleep(500);

      const cam5After = await getCameraPos(page);
      const dist5 = Math.sqrt(
        (cam5After.x - cam5Before.x) ** 2 +
        (cam5After.y - cam5Before.y) ** 2 +
        (cam5After.z - cam5Before.z) ** 2,
      );
      console.log(`  Camera movement: ${dist5.toFixed(2)}`);
      assert(dist5 > 1, "orbit works on empty space after node drag", `dist=${dist5.toFixed(2)}`);
    } else {
      console.log("  SKIP: could not find node screen position");
    }

    // ---- TEST 7b: Orbit over panel area (should still work if panels pass-through) ----
    console.log("\n--- Test 7b: Orbit starting from left panel area ---");
    const cam7bBefore = await getCameraPos(page);

    // Drag starting from the left panel area (200, 300) to center (500, 400)
    await mouseDrag(page, 200, 300, 500, 400, 20);
    await sleep(500);

    const cam7bAfter = await getCameraPos(page);
    const dist7b = Math.sqrt(
      (cam7bAfter.x - cam7bBefore.x) ** 2 +
      (cam7bAfter.y - cam7bBefore.y) ** 2 +
      (cam7bAfter.z - cam7bBefore.z) ** 2,
    );
    console.log(`  Camera movement: ${dist7b.toFixed(2)}`);
    // This tests whether panels pass through pointer events to the canvas
    if (dist7b < 1) {
      console.log("  INFO: Panel is blocking orbit events (expected before fix)");
    }
    assert(dist7b > 1, "orbit works through panel overlay", `dist=${dist7b.toFixed(2)}`);

    // ---- TEST 8: Escape key clears selection ----
    console.log("\n--- Test 8: Escape key clears selection ---");
    await page.keyboard.press("Escape");
    await sleep(500);
    const perfAfterEsc = await page.evaluate(() => ({
      nodeCount: window.__SAMPLEGRAPH_PERF__?.nodeCount,
      drawCalls: window.__SAMPLEGRAPH_PERF__?.drawCalls,
    }));
    assert(perfAfterEsc.nodeCount > 0, `Escape: nodes still rendered (${perfAfterEsc.nodeCount})`);
    assert(perfAfterEsc.drawCalls > 0, `Escape: draw calls > 0 (${perfAfterEsc.drawCalls})`);

    // ---- Final screenshot ----
    const screenshotPath = join(root, "data", "screenshots", "orbit-test.png");
    await page.screenshot({ path: screenshotPath });
    console.log(`\n  Screenshot: ${screenshotPath}`);
  } finally {
    await browser.close();
  }

  console.log(`\n=== RESULTS: ${passed} passed, ${failed} failed ===\n`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error("FATAL:", e);
  process.exit(1);
});
