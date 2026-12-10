import type { TicketPayload } from "@todoke/shared";

/** Dummy XRPL-shaped address used only in tests. */
export const SHOP = "rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY";
export const NOW = 1_800_000_000;

export function payload(over: Partial<TicketPayload> = {}): TicketPayload {
  return {
    v: 1,
    ticketId: "t-1",
    runId: "run-1",
    oracleSnapshotId: "ABC@7",
    policyVersion: "demo-policy-v1",
    zoneId: "NOTO-SUZU",
    tier: "basic",
    asset: { currency: "524C555344000000000000000000000000000000", issuer: "rIssuer" },
    amount: "10",
    shop: SHOP,
    issuedAt: NOW,
    expiresAt: NOW + 3600,
    ...over,
  };
}
