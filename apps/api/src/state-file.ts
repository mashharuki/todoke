import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { toHexField } from "@todoke/shared";
import type { FundingSnapshot, SnapshotableStore } from "./settlement/store";
import type { EligibilityGate } from "./zk/eligibility";
import type { NullifierStore, SnapshotableNullifiers } from "./zk/nullifier-store";

const isSnapshotable = (s: NullifierStore): s is SnapshotableNullifiers =>
  "confirmedList" in s && "restore" in s;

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
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(tmp, `${JSON.stringify(state)}\n`, { mode: 0o600 });
  renameSync(tmp, path);
}

export type PersistedParts = { funding?: SnapshotableStore; eligibility?: EligibilityGate };

export const collectState = async (parts: PersistedParts): Promise<PersistedState> => ({
  version: 1,
  ...(parts.funding && { funding: parts.funding.snapshot() }),
  ...(parts.eligibility && {
    registry: parts.eligibility.registry.leafList.map(toHexField),
    claimed: isSnapshotable(parts.eligibility.nullifiers)
      ? await parts.eligibility.nullifiers.confirmedList()
      : [],
  }),
});

export async function applyState(state: PersistedState, parts: PersistedParts): Promise<void> {
  if (state.funding) parts.funding?.restore(state.funding);
  if (state.registry) parts.eligibility?.registry.restore(state.registry.map((l) => BigInt(l)));
  const nullifiers = parts.eligibility?.nullifiers;
  if (state.claimed && nullifiers && isSnapshotable(nullifiers))
    await nullifiers.restore(state.claimed);
}

/**
 * Saves the state whenever it changed, every `intervalMs`. Changes made in the last interval can
 * be lost in a crash; `flush` writes immediately (used on shutdown).
 */
export function startAutosave(options: {
  path: string;
  parts: PersistedParts;
  intervalMs: number;
}): { flush: () => Promise<void>; stop: () => void } {
  let last = "";
  const flush = async () => {
    const state = await collectState(options.parts);
    const text = JSON.stringify(state);
    if (text === last) return;
    saveState(options.path, state);
    last = text;
  };
  const timer = setInterval(() => void flush(), options.intervalMs);
  timer.unref(); // never keep the process alive just for saving
  return { flush, stop: () => clearInterval(timer) };
}
