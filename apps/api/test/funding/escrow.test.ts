import { RLUSD_TESTNET } from "@todoke/shared";
import { describe, expect, it } from "vitest";
import {
  buildEscrowCancel,
  buildEscrowCreate,
  buildEscrowFinish,
  toRippleTime,
} from "../../src/funding/escrow";

const plan = {
  donor: "rKF3D7HXmWbthDKkHARAQnzFAHPf15XwBF",
  shop: "rfPcPa6c3ZgK3RxWsr46nTKYdmqCvmpxmV",
  amount: "1",
  source: "prefecture" as const,
  finishAfterUnix: 1_800_000_000,
  cancelAfterUnix: 1_800_000_600,
};

describe("buildEscrowCreate", () => {
  it("locks RLUSD for the shop with finish and cancel times in Ripple epoch", () => {
    const tx = buildEscrowCreate(plan);
    expect(tx.Destination).toBe(plan.shop);
    expect(tx.Amount).toEqual({
      currency: RLUSD_TESTNET.currency,
      issuer: RLUSD_TESTNET.issuer,
      value: "1",
    });
    expect(tx.FinishAfter).toBe(toRippleTime(1_800_000_000));
    expect(tx.CancelAfter).toBe(toRippleTime(1_800_000_600));
  });

  it("records the funding source in a memo", () => {
    const memo = buildEscrowCreate({ ...plan, source: "ngo" }).Memos?.[0]?.Memo;
    expect(Buffer.from(memo?.MemoData ?? "", "hex").toString()).toBe("ngo");
  });

  it("rejects non-positive or malformed amounts", () => {
    for (const amount of ["0", "-1", "1e3", "abc", ""]) {
      expect(() => buildEscrowCreate({ ...plan, amount })).toThrow();
    }
  });

  it("requires FinishAfter before CancelAfter", () => {
    expect(() => buildEscrowCreate({ ...plan, finishAfterUnix: plan.cancelAfterUnix })).toThrow();
  });
});

describe("finish and cancel", () => {
  const args = { submitter: plan.shop, owner: plan.donor, offerSequence: 42 };
  it("reference the creating transaction by owner and sequence", () => {
    expect(buildEscrowFinish(args)).toMatchObject({ Owner: plan.donor, OfferSequence: 42 });
    expect(buildEscrowCancel(args)).toMatchObject({ Owner: plan.donor, OfferSequence: 42 });
  });
});
