import type { Dashboard, DashboardSource, DashboardTicket, UnitCounts } from "@todoke/shared";
import type { FundingStore, UnitEscrow } from "./store";

const SOURCES: DashboardSource[] = ["prefecture", "ngo"];
const empty = (): UnitCounts => ({ locked: 0, expired: 0, settled: 0, returned: 0 });

/** Where one unit stands. Expired = past CancelAfter but the return was not sent yet. */
function bucket(e: UnitEscrow, now: number): keyof UnitCounts | undefined {
  if (e.status === "creating") return undefined; // not confirmed on the ledger yet
  if (e.status === "finished") return "settled";
  if (e.status === "cancelled") return "returned";
  return e.cancelAfterUnix <= now ? "expired" : "locked";
}

function count(escrows: UnitEscrow[], now: number): Record<DashboardSource, UnitCounts> {
  const out = { prefecture: empty(), ngo: empty() };
  for (const e of escrows) {
    const b = bucket(e, now);
    if (b) out[e.source][b] += 1;
  }
  return out;
}

/**
 * Funding and settlement per funding source, from what the ledger transactions recorded.
 * Every unit carries its transaction hashes, so each figure can be checked on the ledger.
 */
export async function buildDashboard(store: FundingStore, now: number): Promise<Dashboard> {
  const allEscrows = await store.allEscrows();
  const tickets: DashboardTicket[] = (await store.allTickets()).map((t) => {
    const escrows = allEscrows
      .filter((e) => e.ticketId === t.payload.ticketId)
      .sort((a, b) => a.index - b.index);
    return {
      ticketId: t.payload.ticketId,
      zoneId: t.payload.zoneId,
      tier: t.payload.tier,
      shop: t.payload.shop,
      amount: t.payload.amount,
      funding: t.funding,
      oracleSnapshotId: t.payload.oracleSnapshotId,
      policyVersion: t.payload.policyVersion,
      expiresAt: t.payload.expiresAt,
      bySource: count(escrows, now),
      escrows: escrows.map((e) => ({
        source: e.source,
        status: e.status,
        createTxHash: e.createTxHash,
        finishTxHash: e.finishTxHash,
        cancelTxHash: e.cancelTxHash,
      })),
    };
  });
  const totals = { prefecture: empty(), ngo: empty() };
  for (const t of tickets) {
    for (const s of SOURCES) {
      for (const k of Object.keys(totals[s]) as (keyof UnitCounts)[]) {
        totals[s][k] += t.bySource[s][k];
      }
    }
  }
  return { generatedAt: now, totals, tickets };
}
