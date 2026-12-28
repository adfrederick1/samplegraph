import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs/promises";
import { readFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { app, BrowserWindow, ipcMain, nativeImage } from "electron";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isDev = process.env.ELECTRON_DEV === "1";

const repoDefaults = JSON.parse(
  readFileSync(path.resolve(__dirname, "..", "..", "shared", "defaults.json"), "utf8"),
) as { sidecarPort: number; viteDevPort: number };
const sidecarPort = Number(process.env.SAMPLEGRAPH_PORT) || repoDefaults.sidecarPort;
const viteDevPort = repoDefaults.viteDevPort;

let sidecar: ChildProcess | null = null;

function backendDir(): string {
  return path.resolve(__dirname, "..", "..", "backend");
}

function startSidecar(): void {
  const uvicornArgs = ["run", "uvicorn", "samplegraph.main:app", "--port", String(sidecarPort)];
  if (isDev) {
    uvicornArgs.push("--reload");
  }
  sidecar = spawn("uv", uvicornArgs, {
      cwd: backendDir(),
      stdio: "inherit",
      env: { ...process.env },
    },
  );
  sidecar.on("error", (err) => {
    console.error("Sidecar failed to start", err);
  });
}

function waitForHealth(timeoutMs = 120_000): Promise<void> {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      const req = http.get(`http://127.0.0.1:${sidecarPort}/api/health`, (res) => {
        res.resume();
        if (res.statusCode === 200) {
          resolve();
          return;
        }
        retry();
      });
      req.on("error", retry);
      req.end();
    };
    const retry = () => {
      if (Date.now() - start > timeoutMs) {
        reject(new Error("Backend health check timed out"));
        return;
      }
      setTimeout(tick, 500);
    };
    tick();
  });
}

async function createWindow(): Promise<void> {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    backgroundColor: "#0a0a12",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (isDev) {
    await win.loadURL(`http://localhost:${viteDevPort}`);
  } else {
    await win.loadFile(path.join(__dirname, "..", "dist", "index.html"));
  }
}

app.whenReady().then(async () => {
  startSidecar();
  try {
    await waitForHealth();
  } catch (err) {
    console.error(err);
  }
  await createWindow();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("before-quit", () => {
  if (sidecar && !sidecar.killed) {
    sidecar.kill();
  }
});

ipcMain.handle("read-audio-file", async (_event, filePath: string) => {
  const data = await fs.readFile(filePath);
  return data;
});

// Build a solid 32x32 drag icon (BGRA bitmap). macOS rejects empty/transparent icons.
function buildDragIcon(): Electron.NativeImage {
  const size = 32;
  const buf = Buffer.alloc(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const offset = i * 4;
    buf[offset] = 255;     // B
    buf[offset + 1] = 170; // G
    buf[offset + 2] = 100; // R
    buf[offset + 3] = 200; // A
  }
  return nativeImage.createFromBitmap(buf, { width: size, height: size });
}

let dragIcon: Electron.NativeImage | null = null;

ipcMain.on("start-native-drag", (event, filePaths: unknown) => {
  if (!Array.isArray(filePaths) || filePaths.length === 0) {
    return;
  }
  const paths = filePaths.filter((p): p is string => typeof p === "string" && p.length > 0);
  if (paths.length === 0) {
    return;
  }
  if (!dragIcon) {
    dragIcon = buildDragIcon();
  }
  const sender = event.sender;
  if (process.platform === "darwin" && paths.length > 1) {
    sender.startDrag({ file: paths[0], files: paths, icon: dragIcon });
  } else {
    sender.startDrag({ file: paths[0], icon: dragIcon });
  }
});