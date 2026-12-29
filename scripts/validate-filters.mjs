/**
 * Integration check: filter panel stays open across checkbox toggles.
 * Requires Vite on :5173 and sg-cli on :9877 (or Tauri webview with dev API).
 */
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const puppeteer = require(join(root, "frontend/node_modules/puppeteer"));

const VITE = process.env.SAMPLEGRAPH_VITE_URL ?? "http://localhost:5173/?mock-tauri=1";

async function main() {
  const browser = await puppeteer.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--enable-webgl"],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1400, height: 900 });
  await page.goto(VITE, { waitUntil: "networkidle0", timeout: 120_000 });
  await page.waitForFunction(
    () => window.__SAMPLEGRAPH_PERF__?.nodeCount > 0,
    { timeout: 120_000 },
  );

  // 1. Click the Filters toggle to expand the filter panel
  const toggle = await page.waitForSelector(".filter-toggle-btn", { timeout: 30_000 });
  await toggle.click();
  await new Promise(r => setTimeout(r, 500));
  const expandedBefore = await page.$(".filter-expanded");
  if (!expandedBefore) throw new Error("filter panel did not expand");
  console.log("  PASS: filter panel expanded");

  // 2. Verify dimension sections start collapsed (no visible checkboxes yet)
  const checkboxesBefore = await page.$$(".hierarchy-row input[type=checkbox]");
  if (checkboxesBefore.length > 0) {
    throw new Error(`Expected 0 visible checkboxes when dimensions collapsed, found ${checkboxesBefore.length}`);
  }
  console.log("  PASS: dimension sections start collapsed (0 checkboxes visible)");

  // 3. Click the first dimension header to expand it
  const sectionHeaders = await page.$$(".hierarchy-dim-toggle");
  if (sectionHeaders.length === 0) throw new Error("no dimension toggle headers found");
  await sectionHeaders[0].click();
  await new Promise(r => setTimeout(r, 500));

  // 4. Now find a checkbox in the expanded dimension
  const checkbox = await page.waitForSelector(".hierarchy-row input[type=checkbox]", {
    timeout: 15_000,
  });
  await checkbox.click();
  await new Promise(r => setTimeout(r, 800));

  // 5. Verify the filter panel is still expanded after checkbox click
  const expandedAfter = await page.$(".filter-expanded");
  if (!expandedAfter) {
    throw new Error("filter panel collapsed after checkbox click");
  }
  console.log("  PASS: filter panel stayed open after checkbox click");

  console.log("validate-filters: ok (3/3 passed)");
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});