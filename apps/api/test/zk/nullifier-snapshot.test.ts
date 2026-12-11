import { describe, expect, it } from "vitest";
import { MemoryNullifierStore } from "../../src/zk/nullifier-store";

describe("MemoryNullifierStore snapshot", () => {
  it("lists only confirmed claims, and restores them", async () => {
    const clock = { now: 1_000 };
    const make = () => new MemoryNullifierStore(() => clock.now);
    const store = make();
    const a = await store.reserve("0xaa");
    if (!a.ok) throw new Error("expected a reservation");
    await store.confirm("0xaa", a.claimId);
    await store.reserve("0xbb"); // only reserved
    expect(await store.confirmedList()).toEqual(["0xaa"]);

    const other = make();
    await other.restore(["0xaa"]);
    expect((await other.reserve("0xaa")).ok).toBe(false);
    expect((await other.reserve("0xbb")).ok).toBe(true);
  });
});
