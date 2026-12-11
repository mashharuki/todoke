import type { OracleReceipt, ZoneId } from "@todoke/shared";

export type PublishInput = {
  documentId: number;
  /** Zones to publish. Only zones with a confirmed priority belong here. */
  priorities: { zoneId: ZoneId; priority: number }[];
  /** Called once the signed transaction hash is known, right before submission. */
  /** Awaited BEFORE the transaction is sent, so the hash is saved first. */
  onSubmitted: (receipt: OracleReceipt) => void | Promise<void>;
};

export type PublishResult = Required<Pick<OracleReceipt, "ledgerIndex" | "readBack">>;

/** Publishes zone priorities to a ledger and reads them back from a validated ledger. */
export interface OraclePublisher {
  publish(input: PublishInput): Promise<PublishResult>;
}
