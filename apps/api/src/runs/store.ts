import type { DemoRun } from "@todoke/shared";

/**
 * Demo runs and their Idempotency-Keys. `create` is the atomic step: of several requests with the
 * same key, one creates the run and the others get that run back (DynamoDB: a conditional write).
 * Everything returned is a copy: changes go back only through `save`.
 */
export interface RunStore {
  get(runId: string): Promise<DemoRun | undefined>;
  getByIdempotencyKey(key: string): Promise<DemoRun | undefined>;
  /** Saves a new run. With a key already in use it saves nothing and returns the existing run. */
  create(run: DemoRun, idempotencyKey?: string): Promise<{ run: DemoRun; created: boolean }>;
  /** Replaces a run (a stage moved on). */
  save(run: DemoRun): Promise<void>;
}

/** In-memory run store: local development, tests, and the single-process demo server. */
export class MemoryRunStore implements RunStore {
  private readonly runs = new Map<string, DemoRun>();
  private readonly byIdempotencyKey = new Map<string, string>();

  async get(runId: string): Promise<DemoRun | undefined> {
    const run = this.runs.get(runId);
    return run && structuredClone(run);
  }

  async getByIdempotencyKey(key: string): Promise<DemoRun | undefined> {
    return this.findByKey(key);
  }

  /** No `await` between the check and the write: that is what makes it atomic here. */
  async create(run: DemoRun, idempotencyKey?: string) {
    if (idempotencyKey !== undefined) {
      const existing = this.findByKey(idempotencyKey);
      if (existing) return { run: existing, created: false };
    }
    this.runs.set(run.runId, structuredClone(run));
    if (idempotencyKey !== undefined) this.byIdempotencyKey.set(idempotencyKey, run.runId);
    return { run: structuredClone(run), created: true };
  }

  async save(run: DemoRun): Promise<void> {
    this.runs.set(run.runId, structuredClone(run));
  }

  private findByKey(key: string): DemoRun | undefined {
    const runId = this.byIdempotencyKey.get(key);
    const found = runId === undefined ? undefined : this.runs.get(runId);
    return found && structuredClone(found);
  }
}
