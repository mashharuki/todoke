import {
  DeleteCommand,
  GetCommand,
  PutCommand,
  ScanCommand,
  type ScanCommandInput,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import type { TicketPayload } from "@todoke/shared";
import {
  type AssignResult,
  EXECUTION_LEASE_SECONDS,
  type FundingState,
  type FundingStore,
  type SettledReceipt,
  type TicketRecord,
  type UnitEscrow,
} from "../settlement/store";
import {
  cancellationCodes,
  type Item,
  isConditionFailure,
  key,
  queryAll,
  strip,
  type Table,
  transact,
} from "./table";

/**
 * Funding and settlement state in DynamoDB.
 *
 *   TICKET#<id>   META            the pass and its funding state
 *   TICKET#<id>   ESCROW#<index>  one settlement unit
 *   ISSUED#<run>#<zone> META      a pass exists for this run and zone
 *   RECEIPT#<id>  META            a settled receipt and the unit indexes it took
 *
 * Every decision is a conditional write or a transaction, so concurrent callers cannot both win.
 * Reads that decide something are strongly consistent. No index: the Keeper and the dashboard
 * scan, which is fine at demo scale and never sees stale data.
 */
export class DynamoFundingStore implements FundingStore {
  constructor(private readonly t: Table) {}

  private readonly escrowSk = (index: number) => `ESCROW#${String(index).padStart(4, "0")}`;
  private escrowKey(e: { ticketId: string; index: number }) {
    return key(this.t, `TICKET#${e.ticketId}`, this.escrowSk(e.index));
  }

  // ---- passes

  async registerTicket(
    payload: TicketPayload,
    options: { oncePerZone?: boolean } = {},
  ): Promise<boolean> {
    const issued = {
      Put: {
        TableName: this.t.name,
        Item: {
          ...key(this.t, `ISSUED#${payload.runId}#${payload.zoneId}`),
          ticketId: payload.ticketId,
        },
        ...(options.oncePerZone && { ConditionExpression: "attribute_not_exists(pk)" }),
      },
    };
    const ticket = {
      Put: {
        TableName: this.t.name,
        Item: {
          ...key(this.t, `TICKET#${payload.ticketId}`),
          payload,
          funding: "pending" satisfies FundingState,
        },
        ConditionExpression: "attribute_not_exists(pk)",
      },
    };
    try {
      await transact(this.t, [issued, ticket]);
      return true;
    } catch (e) {
      if (cancellationCodes(e)?.includes("ConditionalCheckFailed")) return false;
      throw e;
    }
  }

  async ticket(ticketId: string): Promise<TicketRecord | undefined> {
    const { Item } = await this.t.doc.send(
      new GetCommand({
        TableName: this.t.name,
        Key: key(this.t, `TICKET#${ticketId}`),
        ConsistentRead: true,
      }),
    );
    return toTicket(Item);
  }

  async allTickets(): Promise<TicketRecord[]> {
    const items = await this.scan({
      FilterExpression: "begins_with(pk, :p) AND sk = :meta",
      ExpressionAttributeValues: { ":p": `${this.t.prefix}TICKET#`, ":meta": "META" },
    });
    return items.map(toTicket).filter((x): x is TicketRecord => x !== undefined);
  }

  async setFunding(ticketId: string, funding: FundingState, error?: string): Promise<void> {
    try {
      await this.t.doc.send(
        new UpdateCommand({
          TableName: this.t.name,
          Key: key(this.t, `TICKET#${ticketId}`),
          UpdateExpression:
            error === undefined
              ? "SET funding = :f REMOVE #error"
              : "SET funding = :f, #error = :e",
          ConditionExpression: "attribute_exists(pk)",
          ExpressionAttributeNames: { "#error": "error" },
          ExpressionAttributeValues:
            error === undefined ? { ":f": funding } : { ":f": funding, ":e": error },
        }),
      );
    } catch (e) {
      if (!isConditionFailure(e)) throw e; // unknown pass: nothing to update
    }
  }

  async reopenFunding(ticketId: string, maxAttempts: number): Promise<boolean> {
    try {
      await this.t.doc.send(
        new UpdateCommand({
          TableName: this.t.name,
          Key: key(this.t, `TICKET#${ticketId}`),
          UpdateExpression:
            "SET funding = :pending, fundingAttempts = if_not_exists(fundingAttempts, :zero) + :one REMOVE #error",
          // Only one caller can move `failed` to `pending`, and only while attempts are left.
          ConditionExpression:
            "funding = :failed AND (attribute_not_exists(fundingAttempts) OR fundingAttempts < :max)",
          ExpressionAttributeNames: { "#error": "error" },
          ExpressionAttributeValues: {
            ":pending": "pending",
            ":failed": "failed",
            ":zero": 0,
            ":one": 1,
            ":max": maxAttempts,
          },
        }),
      );
      return true;
    } catch (e) {
      if (isConditionFailure(e)) return false;
      throw e;
    }
  }

  // ---- units

  async addEscrow(escrow: UnitEscrow): Promise<boolean> {
    try {
      await this.t.doc.send(
        new PutCommand({
          TableName: this.t.name,
          Item: { ...this.escrowKey(escrow), ...clean(escrow) },
          ConditionExpression: "attribute_not_exists(pk)",
        }),
      );
      return true;
    } catch (e) {
      if (isConditionFailure(e)) return false; // another worker recorded this unit first
      throw e;
    }
  }

  async markLocked(escrow: { ticketId: string; index: number }): Promise<boolean> {
    return this.updateIf(escrow, "SET #st = :locked REMOVE lastLedgerSequence", "#st = :creating", {
      ":locked": "locked",
      ":creating": "creating",
    });
  }

  async discardCreating(escrow: { ticketId: string; index: number }): Promise<boolean> {
    try {
      await this.t.doc.send(
        new DeleteCommand({
          TableName: this.t.name,
          Key: this.escrowKey(escrow),
          ConditionExpression: "#st = :creating",
          ExpressionAttributeNames: { "#st": "status" },
          ExpressionAttributeValues: { ":creating": "creating" },
        }),
      );
      return true;
    } catch (e) {
      if (isConditionFailure(e)) return false;
      throw e;
    }
  }

  async creatingEscrows(): Promise<UnitEscrow[]> {
    return this.scanEscrows("#st = :creating", { ":creating": "creating" });
  }

  async escrowsOf(ticketId: string): Promise<UnitEscrow[]> {
    const items = await queryAll(this.t, {
      KeyConditionExpression: "pk = :pk AND begins_with(sk, :e)",
      ExpressionAttributeValues: { ":pk": `${this.t.prefix}TICKET#${ticketId}`, ":e": "ESCROW#" },
    });
    return items.map((i) => strip<UnitEscrow>(i) as UnitEscrow).sort((a, b) => a.index - b.index);
  }

  async allEscrows(): Promise<UnitEscrow[]> {
    return this.scanEscrows(undefined, {});
  }

  async dueEscrows(now: number): Promise<UnitEscrow[]> {
    return this.scanEscrows("#st IN (:locked, :assigned) AND cancelAfterUnix <= :now", {
      ":locked": "locked",
      ":assigned": "assigned",
      ":now": now,
    });
  }

  // ---- receipts

  async receipt(receiptId: string): Promise<SettledReceipt | undefined> {
    const item = await this.receiptItem(receiptId);
    if (!item) return undefined;
    const { indexes: _indexes, ...receipt } = item;
    return receipt as SettledReceipt;
  }

  async escrowsOfReceipt(receiptId: string): Promise<UnitEscrow[]> {
    const item = await this.receiptItem(receiptId);
    if (!item) return [];
    const indexes = new Set<number>(item.indexes as number[]);
    return (await this.escrowsOf(item.ticketId as string)).filter((e) => indexes.has(e.index));
  }

  async setReceiptError(receiptId: string, error: string | undefined): Promise<void> {
    try {
      await this.t.doc.send(
        new UpdateCommand({
          TableName: this.t.name,
          Key: key(this.t, `RECEIPT#${receiptId}`),
          UpdateExpression: error === undefined ? "REMOVE #error" : "SET #error = :e",
          ConditionExpression: "attribute_exists(pk)",
          ExpressionAttributeNames: { "#error": "error" },
          ...(error !== undefined && { ExpressionAttributeValues: { ":e": error } }),
        }),
      );
    } catch (e) {
      if (!isConditionFailure(e)) throw e;
    }
  }

  async assignReceipt(receipt: SettledReceipt, escrows: UnitEscrow[]): Promise<AssignResult> {
    const put = {
      Put: {
        TableName: this.t.name,
        Item: {
          ...key(this.t, `RECEIPT#${receipt.receiptId}`),
          ...clean(receipt),
          indexes: escrows.map((e) => e.index),
        },
        ConditionExpression: "attribute_not_exists(pk)",
      },
    };
    const takes = escrows.map((e) => ({
      Update: {
        TableName: this.t.name,
        Key: this.escrowKey(e),
        UpdateExpression: "SET #st = :assigned, receiptId = :r",
        ConditionExpression: "#st = :locked",
        ExpressionAttributeNames: { "#st": "status" },
        ExpressionAttributeValues: {
          ":assigned": "assigned",
          ":locked": "locked",
          ":r": receipt.receiptId,
        },
      },
    }));
    try {
      await transact(this.t, [put, ...takes]);
      return "ok";
    } catch (e) {
      const codes = cancellationCodes(e);
      // Only a failed condition is an answer; contention that never ended is an error to retry.
      if (!codes?.includes("ConditionalCheckFailed")) throw e;
      return codes[0] === "ConditionalCheckFailed" ? "receipt-exists" : "conflict";
    }
  }

  // ---- sending

  async acquireExecution(escrow: UnitEscrow): Promise<boolean> {
    const now = this.t.now();
    return this.updateIf(
      escrow,
      "SET execLeaseUntil = :until",
      "#st IN (:locked, :assigned) AND (attribute_not_exists(execLeaseUntil) OR execLeaseUntil < :now)",
      {
        ":until": now + EXECUTION_LEASE_SECONDS,
        ":now": now,
        ":locked": "locked",
        ":assigned": "assigned",
      },
    );
  }

  async releaseExecution(escrow: UnitEscrow): Promise<void> {
    await this.updateIf(escrow, "REMOVE execLeaseUntil", "attribute_exists(pk)", {});
  }

  async recordPending(escrow: UnitEscrow, txHash: string): Promise<void> {
    await this.updateIf(escrow, "SET pendingTxHash = :h", "attribute_exists(pk)", { ":h": txHash });
  }

  async closeEscrow(
    escrow: UnitEscrow,
    status: "finished" | "cancelled",
    txHash: string,
  ): Promise<boolean> {
    const hashField = status === "finished" ? "finishTxHash" : "cancelTxHash";
    return this.updateIf(
      escrow,
      `SET #st = :status, ${hashField} = :h REMOVE pendingTxHash, execLeaseUntil`,
      "#st IN (:locked, :assigned)",
      { ":status": status, ":h": txHash, ":locked": "locked", ":assigned": "assigned" },
    );
  }

  // ---- helpers

  /** One conditional update of a unit. False when the condition did not hold. */
  private async updateIf(
    escrow: { ticketId: string; index: number },
    update: string,
    condition: string,
    values: Record<string, unknown>,
  ): Promise<boolean> {
    try {
      await this.t.doc.send(
        new UpdateCommand({
          TableName: this.t.name,
          Key: this.escrowKey(escrow),
          UpdateExpression: update,
          ConditionExpression: condition,
          // DynamoDB refuses names or values that no expression uses.
          ...((update + condition).includes("#st") && {
            ExpressionAttributeNames: { "#st": "status" },
          }),
          ...(Object.keys(values).length > 0 && { ExpressionAttributeValues: values }),
        }),
      );
      return true;
    } catch (e) {
      if (isConditionFailure(e)) return false;
      throw e;
    }
  }

  private async receiptItem(receiptId: string): Promise<Item | undefined> {
    const { Item } = await this.t.doc.send(
      new GetCommand({
        TableName: this.t.name,
        Key: key(this.t, `RECEIPT#${receiptId}`),
        ConsistentRead: true,
      }),
    );
    return strip<Item>(Item);
  }

  private async scanEscrows(
    statusFilter: string | undefined,
    values: Record<string, unknown>,
  ): Promise<UnitEscrow[]> {
    const items = await this.scan({
      FilterExpression: `begins_with(pk, :p) AND begins_with(sk, :e)${statusFilter ? ` AND ${statusFilter}` : ""}`,
      ...(statusFilter && { ExpressionAttributeNames: { "#st": "status" } }),
      ExpressionAttributeValues: { ":p": `${this.t.prefix}TICKET#`, ":e": "ESCROW#", ...values },
    });
    return items.map((i) => strip<UnitEscrow>(i) as UnitEscrow);
  }

  /** A strongly consistent scan of every page. */
  private async scan(input: Omit<ScanCommandInput, "TableName">): Promise<Item[]> {
    const out: Item[] = [];
    let start: Item | undefined;
    do {
      const page = await this.t.doc.send(
        new ScanCommand({
          ...input,
          TableName: this.t.name,
          ConsistentRead: true,
          ExclusiveStartKey: start,
        }),
      );
      out.push(...(page.Items ?? []));
      start = page.LastEvaluatedKey;
    } while (start);
    return out;
  }
}

/** DynamoDB cannot store `undefined`: drop those attributes. */
const clean = <T extends object>(value: T): Item =>
  Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined));

function toTicket(item: Item | undefined): TicketRecord | undefined {
  const t = strip<TicketRecord>(item);
  return (
    t && {
      payload: t.payload,
      funding: t.funding,
      ...(t.error !== undefined && { error: t.error }),
      ...(t.fundingAttempts !== undefined && { fundingAttempts: t.fundingAttempts }),
    }
  );
}
