import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import puppeteer from "puppeteer";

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

await page.goto("http://localhost:5173/", { waitUntil: "networkidle0", timeout: 60000 });
await new Promise((r) => setTimeout(r, 8000));

const dir = dirname(fileURLToPath(import.meta.url));
const shotBase = join(dir, "..");

const clickedEmbedding = await page.evaluate(() => {
  const buttons = [...document.querySelectorAll("button")];
  const btn = buttons.find((b) => b.textContent?.trim() === "Embedding");
  if (!btn) return false;
  btn.click();
  return true;
});
if (clickedEmbedding) {
  await new Promise((r) => setTimeout(r, 4000));
  await page.screenshot({ path: join(shotBase, "tmp-validate-projection.png") });
}

const canvas = await page.$("canvas");
if (canvas) {
  const box = await canvas.boundingBox();
  if (box) {
    await page.mouse.click(box.x + box.width * 0.52, box.y + box.height * 0.48);
    await new Promise((r) => setTimeout(r, 2500));
    await page.screenshot({ path: join(shotBase, "tmp-validate-sparkle.png") });
  }
}

const state = await page.evaluate(() => {
  const canvas = document.querySelector("canvas");
  const status = document.querySelector(".graph-status")?.textContent ?? "";
  const stats = document.querySelector(".panel-stats .stat-value")?.textContent ?? "";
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

const shotPath = join(dirname(fileURLToPath(import.meta.url)), "..", "tmp-validate.png");
await page.screenshot({ path: shotPath });
writeFileSync(
  join(dirname(shotPath), "tmp-validate-state.json"),
  JSON.stringify(state, null, 2),
);

console.log("UI state:", JSON.stringify(state, null, 2));
console.log("Screenshot:", shotPath);
if (errors.length) {
  console.log("Page errors:");
  errors.forEach((e) => console.log(e));
}
const noisy = logs.filter((l) => !l.includes("Autofill"));
if (noisy.length) {
  console.log("Console:", noisy.slice(0, 20).join("\n"));
}

await browser.close();
process.exit(state.hasCanvas && state.h2 === "SampleGraph" ? 0 : 1);