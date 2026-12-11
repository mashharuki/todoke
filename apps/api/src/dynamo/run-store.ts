import { GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import type { DemoRun } from "@todoke/shared";
import type { RunStore } from "../runs/store";
import { cancellationCodes, key, strip, type Table, transact } from "./table";

/**
 * Runs in DynamoDB. `RUN#<id>` holds the run; `IDEM#<key>` points an Idempotency-Key at its run.
 * `create` writes both in one transaction that fails when the key is taken, so of any number of
 * concurrent requests with the same key exactly one creates the run.
 */
export class DynamoRunStore implements RunStore {
  constructor(private readonly t: Table) {}

  async get(runId: string): Promise<DemoRun | undefined> {
    const { Item } = await this.t.doc.send(
      new GetCommand({
        TableName: this.t.name,
        Key: key(this.t, `RUN#${runId}`),
        ConsistentRead: true,
      }),
    );
    return strip<{ run: DemoRun }>(Item)?.run;
  }

  async getByIdempotencyKey(idempotencyKey: string): Promise<DemoRun | undefined> {
    const { Item } = await this.t.doc.send(
      new GetCommand({
        TableName: this.t.name,
        Key: key(this.t, `IDEM#${idempotencyKey}`),
        ConsistentRead: true,
      }),
    );
    const runId = strip<{ runId: string }>(Item)?.runId;
    return runId === undefined ? undefined : this.get(runId);
  }

  async create(run: DemoRun, idempotencyKey?: string) {
    const putRun = {
      Put: {
        TableName: this.t.name,
        Item: { ...key(this.t, `RUN#${run.runId}`), run },
        ConditionExpression: "attribute_not_exists(pk)",
      },
    };
    if (idempotencyKey === undefined) {
      await transact(this.t, [putRun]);
      return { run, created: true };
    }
    const putKey = {
      Put: {
        TableName: this.t.name,
        Item: { ...key(this.t, `IDEM#${idempotencyKey}`), runId: run.runId },
        ConditionExpression: "attribute_not_exists(pk)",
      },
    };
    try {
      await transact(this.t, [putKey, putRun]);
      return { run, created: true };
    } catch (e) {
      if (cancellationCodes(e)?.[0] === "ConditionalCheckFailed") {
        const existing = await this.getByIdempotencyKey(idempotencyKey);
        if (existing) return { run: existing, created: false };
      }
      throw e;
    }
  }

  async save(run: DemoRun): Promise<void> {
    await this.t.doc.send(
      new PutCommand({ TableName: this.t.name, Item: { ...key(this.t, `RUN#${run.runId}`), run } }),
    );
  }
}
