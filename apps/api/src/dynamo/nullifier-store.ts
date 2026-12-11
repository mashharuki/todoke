import { randomUUID } from "node:crypto";
import { DeleteCommand, PutCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import {
  type NullifierStore,
  RESERVATION_LEASE_SECONDS,
  type Reservation,
} from "../zk/nullifier-store";
import { isConditionFailure, key, type Table } from "./table";

/**
 * Nullifiers in DynamoDB. Item `NULL#<hex>`: `status` (reserved | issued), `claimId`, `leaseUntil`.
 * `reserve` is ONE conditional put: it succeeds only on a missing item or an expired reservation,
 * so of any number of concurrent requests exactly one wins.
 */
export class DynamoNullifierStore implements NullifierStore {
  constructor(private readonly t: Table) {}

  async reserve(nullifier: string): Promise<Reservation> {
    const claimId = randomUUID();
    try {
      await this.t.doc.send(
        new PutCommand({
          TableName: this.t.name,
          Item: {
            ...key(this.t, `NULL#${nullifier}`),
            status: "reserved",
            claimId,
            leaseUntil: this.t.now() + RESERVATION_LEASE_SECONDS,
          },
          ConditionExpression:
            "attribute_not_exists(pk) OR (#status = :reserved AND leaseUntil < :now)",
          ExpressionAttributeNames: { "#status": "status" },
          ExpressionAttributeValues: { ":reserved": "reserved", ":now": this.t.now() },
        }),
      );
      return { ok: true, claimId };
    } catch (e) {
      if (isConditionFailure(e)) return { ok: false };
      throw e;
    }
  }

  async confirm(nullifier: string, claimId: string): Promise<void> {
    try {
      await this.t.doc.send(
        new UpdateCommand({
          TableName: this.t.name,
          Key: key(this.t, `NULL#${nullifier}`),
          UpdateExpression: "SET #status = :issued REMOVE leaseUntil",
          ConditionExpression: "claimId = :claimId",
          ExpressionAttributeNames: { "#status": "status" },
          ExpressionAttributeValues: { ":issued": "issued", ":claimId": claimId },
        }),
      );
    } catch (e) {
      if (!isConditionFailure(e)) throw e; // someone else owns it now: nothing to confirm
    }
  }

  async release(nullifier: string, claimId: string): Promise<void> {
    try {
      await this.t.doc.send(
        new DeleteCommand({
          TableName: this.t.name,
          Key: key(this.t, `NULL#${nullifier}`),
          ConditionExpression: "claimId = :claimId AND #status = :reserved",
          ExpressionAttributeNames: { "#status": "status" },
          ExpressionAttributeValues: { ":claimId": claimId, ":reserved": "reserved" },
        }),
      );
    } catch (e) {
      if (!isConditionFailure(e)) throw e; // confirmed, or not ours any more: leave it
    }
  }
}
