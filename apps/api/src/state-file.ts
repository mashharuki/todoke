import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { toHexField } from "@todoke/shared";
import type { FundingSnapshot, FundingStore } from "./settlement/store";
import type { EligibilityGate } from "./zk/eligibility";

/**
 * What survives a restart: the Escrows backing issued passes (needed to settle and to return
 * unused funds), the settled receipts, the registry and the nullifiers already used.
 * Plain JSON with no keys or seeds. Runs are not saved: a new run is made after a restart.
 */
export type PersistedState = {
  version: 1;
  funding?: FundingSnapshot;
  /** Registry leaves as 0x hex. */
  registry?: string[];
  /** Nullifiers already used, as 0x hex. */
  claimed?: string[];
};

/** Returns undefined when there is no file yet. A corrupt file is an error: never overwrite it. */
export function loadState(path: string): PersistedState | undefined {
  if (!existsSync(path)) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    throw new Error(`State file is not valid JSON: ${path} (fix or remove it)`);
  }
  if (
    typeof parsed !== "object" ||
    parsed === null ||
    (parsed as { version?: unknown }).version !== 1
  ) {
    throw new Error(`State file has an unknown format: ${path}`);
  }
  return parsed as PersistedState;
}

/** Writes to a temporary file and renames it, so a crash never leaves a half-written file. */
export function saveState(path: string, state: PersistedState): void {
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(state)}\n`, { mode: 0o600 });
  renameSync(tmp, path);
}

export type PersistedParts = { funding?: FundingStore; eligibility?: EligibilityGate };

export const collectState = (parts: PersistedParts): PersistedState => ({
  version: 1,
  ...(parts.funding && { funding: parts.funding.snapshot() }),
  ...(parts.eligibility && {
    registry: parts.eligibility.registry.leafList.map(toHexField),
    claimed: [...parts.eligibility.claimed],
  }),
});

export function applyState(state: PersistedState, parts: PersistedParts): void {
  if (state.funding) parts.funding?.restore(state.funding);
  if (state.registry) parts.eligibility?.registry.restore(state.registry.map((l) => BigInt(l)));
  if (state.claimed) {
    parts.eligibility?.claimed.clear();
    for (const n of state.claimed) parts.eligibility?.claimed.add(n);
  }
}

/**
 * Saves the state whenever it changed, every `intervalMs`. Changes made in the last interval can
 * be lost in a crash; `flush` writes immediately (used on shutdown).
 */
export function startAutosave(options: {
  path: string;
  parts: PersistedParts;
  intervalMs: number;
}): { flush: () => void; stop: () => void } {
  let last = "";
  const flush = () => {
    const state = collectState(options.parts);
    const text = JSON.stringify(state);
    if (text === last) return;
    saveState(options.path, state);
    last = text;
  };
  const timer = setInterval(flush, options.intervalMs);
  timer.unref(); // never keep the process alive just for saving
  return { flush, stop: () => clearInterval(timer) };
}
