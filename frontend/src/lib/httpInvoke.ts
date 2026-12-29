import { CLI_DEV_PORT } from "./repoDefaults";

const SIDECAR_URL = `http://127.0.0.1:${CLI_DEV_PORT}/api/invoke`;

export async function httpInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const res = await fetch(SIDECAR_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ cmd, args: args ?? {} }),
  });
  const body = (await res.json()) as { ok?: boolean; result?: T; error?: string };
  if (!res.ok || body.error) {
    throw new Error(body.error ?? `HTTP ${res.status}`);
  }
  return body.result as T;
}