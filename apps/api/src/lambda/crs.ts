import { copyFileSync, mkdirSync, readdirSync } from "node:fs";

/**
 * Barretenberg needs its reference string (CRS) even to verify a proof, and wants a writable
 * folder. The files ship inside the bundle (read-only), so copy them to /tmp once per cold start
 * and point bb.js at the copy. This avoids downloading 54 MB at every cold start.
 */
export function stageCrs(from: URL, to = "/tmp/bb-crs"): void {
  mkdirSync(to, { recursive: true });
  for (const file of readdirSync(from)) copyFileSync(new URL(file, from), `${to}/${file}`);
  process.env.CRS_PATH = to;
}
