import { PutCommand } from "@aws-sdk/lib-dynamodb";
import { toHexField } from "@todoke/shared";
import type { RegistryStore } from "../zk/registry-store";
import { isConditionFailure, key, queryAll, type Table } from "./table";

/** Registry leaves in DynamoDB: item `REGISTRY` / `LEAF#<slot>`, written once per slot. */
export class DynamoRegistryStore implements RegistryStore {
  constructor(private readonly t: Table) {}

  async leaves(): Promise<bigint[]> {
    const items = await queryAll(this.t, {
      KeyConditionExpression: "pk = :pk AND begins_with(sk, :leaf)",
      ExpressionAttributeValues: { ":pk": `${this.t.prefix}REGISTRY`, ":leaf": "LEAF#" },
    });
    // Zero-padded slot numbers sort as text in slot order.
    return items.map((i) => BigInt(i.leaf as string));
  }

  async append(slot: number, leaf: bigint): Promise<boolean> {
    try {
      await this.t.doc.send(
        new PutCommand({
          TableName: this.t.name,
          Item: {
            ...key(this.t, "REGISTRY", `LEAF#${String(slot).padStart(4, "0")}`),
            leaf: toHexField(leaf),
          },
          ConditionExpression: "attribute_not_exists(pk)",
        }),
      );
      return true;
    } catch (e) {
      if (isConditionFailure(e)) return false;
      throw e;
    }
  }
}
