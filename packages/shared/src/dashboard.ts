/** Funding sources the dashboard tracks separately. */
export type DashboardSource = "prefecture" | "ngo";

/**
 * Settlement units (1 unit = 1 RLUSD) of one funding source, by what happened to them.
 * locked: waiting for use; expired: deadline passed, return not yet sent;
 * settled: paid to the shop; returned: sent back to the donor.
 */
export type UnitCounts = { locked: number; expired: number; settled: number; returned: number };

export type DashboardEscrow = {
  source: DashboardSource;
  status: "creating" | "locked" | "assigned" | "finished" | "cancelled";
  createTxHash: string;
  finishTxHash?: string;
  cancelTxHash?: string;
};

export type DashboardTicket = {
  ticketId: string;
  zoneId: string;
  tier: "basic" | "upper";
  shop: string;
  /** Face value (RLUSD). */
  amount: string;
  funding: "pending" | "funded" | "failed";
  /** The confirmed Oracle entry the pass is bound to: `<txHash>@<ledgerIndex>`. */
  oracleSnapshotId: string;
  policyVersion: string;
  expiresAt: number;
  bySource: Record<DashboardSource, UnitCounts>;
  escrows: DashboardEscrow[];
};

export type Dashboard = {
  /** Unix seconds. */
  generatedAt: number;
  totals: Record<DashboardSource, UnitCounts>;
  tickets: DashboardTicket[];
};
