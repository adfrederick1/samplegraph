import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

export const repoDefaults = JSON.parse(
  readFileSync(join(root, "shared/defaults.json"), "utf8"),
);