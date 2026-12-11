import { describe, expect, it } from "vitest";
import { accountUrl, txUrl } from "../src/explorer";

describe("explorer links", () => {
  it("points to the XRPL Testnet explorer", () => {
    expect(txUrl("ABC123")).toBe("https://testnet.xrpl.org/transactions/ABC123");
    expect(accountUrl("rShop")).toBe("https://testnet.xrpl.org/accounts/rShop");
  });
});
