import type { DemoRun } from "@todoke/shared";
import { describe, expect, it } from "vitest";
import type { RunStore } from "../../src/runs/store";
import { confirmedRun } from "../helpers/confirmed-run";

const run = (runId: string): DemoRun => ({ ...confirmedRun(1_800_000_000), runId });

/** Runs against every RunStore implementation (memory now, DynamoDB later). */
export function runStoreContract(name: string, make: () => RunStore) {
  describe(`RunStore contract: ${name}`, () => {
    it("creates exactly one run when the same key arrives 20 times at once", async () => {
      const store = make();
      const results = await Promise.all(
        Array.from({ length: 20 }, (_, i) => store.create(run(`run-${i}`), "key-1")),
      );
      expect(results.filter((r) => r.created)).toHaveLength(1);
      const winner = results.find((r) => r.created)?.run.runId;
      expect(new Set(results.map((r) => r.run.runId))).toEqual(new Set([winner]));
      expect((await store.getByIdempotencyKey("key-1"))?.runId).toBe(winner);
    });

    it("creates separate runs for separate keys, and for no key", async () => {
      const store = make();
      expect((await store.create(run("a"), "k1")).created).toBe(true);
      expect((await store.create(run("b"), "k2")).created).toBe(true);
      expect((await store.create(run("c"))).created).toBe(true);
      expect((await store.create(run("d"))).created).toBe(true);
    });

    it("returns copies and saves progress only through save", async () => {
      const store = make();
      await store.create(run("a"));
      const loaded = await store.get("a");
      const before = loaded?.status;
      if (loaded) loaded.status = "received";
      expect((await store.get("a"))?.status).toBe(before);
      await store.save({ ...run("a"), status: "received" });
      expect((await store.get("a"))?.status).toBe("received");
    });

    it("returns undefined for unknown runs and keys", async () => {
      const store = make();
      expect(await store.get("nope")).toBeUndefined();
      expect(await store.getByIdempotencyKey("nope")).toBeUndefined();
    });
  });
}
