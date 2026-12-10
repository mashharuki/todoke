import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
// The register runs this in the browser; here it must accept what the API signs.
import { verifyTicketToken } from "../../../web/src/offline/ticket-token";
import { createRun } from "../../src/runs/create-run";
import { exportPublicKey } from "../../src/ticket/keys";
import { issueTicket } from "../../src/ticket/ticket";

const NOW = 1_800_000_000;
const SHOP = "rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY";

describe("API-issued pass vs the register's browser-side verification", () => {
  it("is accepted offline with the published public key, and bound to its shop", async () => {
    const keys = generateKeyPairSync("ed25519");
    const base = createRun("noto-full-v1");
    const run = {
      ...base,
      status: "oracle-confirmed" as const,
      oracle: {
        account: "rOracle",
        documentId: 1,
        txHash: "ABC",
        lastUpdateTime: NOW,
        ledgerIndex: 7,
        readBack: base.scores.flatMap((s) =>
          s.priority === null ? [] : [{ zoneId: s.zoneId, priority: s.priority }],
        ),
      },
    };
    const issued = issueTicket(
      run,
      { zoneId: "NOTO-SUZU", shop: SHOP, expiresAt: NOW + 3600, now: NOW },
      keys.privateKey,
    );
    expect(issued.ok).toBe(true);
    if (!issued.ok) return;

    const spki = exportPublicKey(keys.publicKey);
    const ok = await verifyTicketToken(issued.token, spki, { shop: SHOP, now: NOW });
    expect(ok).toEqual({ ok: true, payload: issued.payload });
    expect(await verifyTicketToken(issued.token, spki, { shop: "rOther", now: NOW })).toMatchObject(
      { reason: "wrong-shop" },
    );
  });
});
