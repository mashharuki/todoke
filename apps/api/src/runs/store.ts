import type { DemoRun } from "@todoke/shared";

/** In-memory run store. Replaced by Aurora once the AWS backend exists. */
export class RunStore {
  private readonly runs = new Map<string, DemoRun>();
  private readonly byIdempotencyKey = new Map<string, string>();

  get(runId: string): DemoRun | undefined {
    return this.runs.get(runId);
  }

  getByIdempotencyKey(key: string): DemoRun | undefined {
    const runId = this.byIdempotencyKey.get(key);
    return runId === undefined ? undefined : this.runs.get(runId);
  }

  save(run: DemoRun, idempotencyKey?: string): void {
    this.runs.set(run.runId, run);
    if (idempotencyKey !== undefined) this.byIdempotencyKey.set(idempotencyKey, run.runId);
  }
}
