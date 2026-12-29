#!/usr/bin/env node
/**
 * Dev CLI: drives the Vite UI with mock-tauri + Rust sg-cli HTTP sidecar.
 * Requires: frontend dev server (5173), sg-cli (9877).
 */
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { mkdirSync } from "node:fs";

import { repoDefaults } from "./loadDefaults.mjs";

const require = createRequire(import.meta.url);
const puppeteer = require(join(dirname(fileURLToPath(import.meta.url)), "../frontend/node_modules/puppeteer"));

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const DEV_URL = process.env.SAMPLEGRAPH_DEV_URL ?? "http://localhost:5173/?mock-tauri=1";

const args = process.argv.slice(2);
const cmd = args[0] ?? "snapshot";

async function sidecarInvoke(cmdName, invokeArgs = {}) {
  const res = await fetch(`http://127.0.0.1:${repoDefaults.cliDevPort}/api/invoke`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ cmd: cmdName, args: invokeArgs }),
  });
  const body = await res.json();
  if (!res.ok || body.error) {
    throw new Error(body.error ?? `sidecar HTTP ${res.status}`);
  }
  return body.result;
}

function summarizeSnapshot(snap) {
  return {
    nodeCount: snap.nodes?.length ?? 0,
    linkCount: snap.links?.length ?? 0,
    graphGeneration: snap.graphGeneration,
    layoutMode: snap.layoutMode,
    colorBy: snap.colorBy,
    densityNote: snap.densityNote,
    selectedId: snap.selection?.selectedId ?? null,
  };
}

let browser;
let page;

async function ensurePage() {
  if (page) return page;
  browser = await puppeteer.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--enable-webgl"],
  });
  page = await browser.newPage();
  await page.setViewport({ width: 1400, height: 900 });
  await page.goto(DEV_URL, { waitUntil: "networkidle0", timeout: 120000 });
  await page.waitForFunction(
    () => {
      const p = window.__SAMPLEGRAPH_PERF__;
      return p && p.nodeCount > 0;
    },
    { timeout: 120000 },
  );
  return page;
}

async function shutdown() {
  if (browser) await browser.close();
}

async function main() {
  try {
    if (cmd === "sidecar-snapshot") {
      const full = args.includes("--full");
      const snap = await sidecarInvoke("get_graph_snapshot");
      console.log(JSON.stringify(full ? snap : summarizeSnapshot(snap), null, 2));
      return;
    }

    if (cmd === "sidecar-click") {
      const id = Number(args[1]);
      if (!Number.isFinite(id)) throw new Error("usage: sg sidecar-click <id>");
      const result = await sidecarInvoke("click_node", { id });
      console.log(JSON.stringify(result, null, 2));
      return;
    }

    const p = await ensurePage();

    await p.waitForFunction(() => Boolean(window.__SAMPLEGRAPH_DEV__), { timeout: 120000 });

    if (cmd === "snapshot") {
      const full = args.includes("--full");
      const snap = await p.evaluate(async (wantFull) => {
        return window.__SAMPLEGRAPH_DEV__?.getSnapshot(wantFull);
      }, full);
      console.log(JSON.stringify(snap, null, 2));
      return;
    }

    if (cmd === "click") {
      const id = Number(args[1]);
      if (!Number.isFinite(id)) throw new Error("usage: sg click <id>");
      const result = await p.evaluate((nodeId) => window.__SAMPLEGRAPH_DEV__?.clickNode(nodeId), id);
      console.log(JSON.stringify(result, null, 2));
      await new Promise((r) => setTimeout(r, 500));
      return;
    }

    if (cmd === "set-color") {
      const value = args[1];
      if (!value) throw new Error("usage: sg set-color <genre|key|...>");
      await p.evaluate((colorBy) => window.__SAMPLEGRAPH_DEV__?.setColorBy(colorBy), value);
      console.log("ok");
      await new Promise((r) => setTimeout(r, 300));
      return;
    }

    if (cmd === "set-layout") {
      const mode = args[1];
      if (!mode) throw new Error("usage: sg set-layout <force|projection>");
      await p.evaluate((layoutMode) => window.__SAMPLEGRAPH_DEV__?.setLayoutMode(layoutMode), mode);
      console.log("ok");
      await new Promise((r) => setTimeout(r, 800));
      return;
    }

    if (cmd === "perf") {
      const perf = await p.evaluate(() => window.__SAMPLEGRAPH_DEV__?.perf());
      console.log(JSON.stringify(perf, null, 2));
      return;
    }

    if (cmd === "export-png") {
      const outDir = join(root, "data", "screenshots");
      mkdirSync(outDir, { recursive: true });
      const ts = Date.now();
      const outPath = args[1] ? join(root, args[1]) : join(outDir, `sg-${ts}.png`);
      const saved = await p.evaluate(async () => {
        if (window.samplegraph?.exportPng) {
          return window.samplegraph.exportPng();
        }
        const canvas = document.querySelector("canvas");
        if (!canvas) throw new Error("no canvas");
        return null;
      });
      if (saved) {
        console.log(saved);
        return;
      }
      const canvas = await p.$("canvas");
      if (!canvas) throw new Error("no canvas element");
      await canvas.screenshot({ path: outPath });
      console.log(outPath);
      return;
    }

    console.error(`Unknown command: ${cmd}`);
    console.error("Commands: snapshot, click, set-color, set-layout, export-png, perf, sidecar-snapshot, sidecar-click");
    process.exit(1);
  } finally {
    await shutdown();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});