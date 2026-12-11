import { randomUUID } from "node:crypto";
import { PutCommand } from "@aws-sdk/lib-dynamodb";
import type { Job, Jobs } from "../jobs";
import { key, type Table } from "./table";

/** Jobs are kept for a day: long enough to be delivered and retried, then DynamoDB drops them. */
const JOB_TTL_SECONDS = 86_400;

/**
 * The job queue is the table itself: a job is an item `JOB#<id>`, and the table's stream starts
 * the worker Lambda for each new item. The job is stored before the request is answered, so a
 * crash between the two never loses it; delivery is at least once, and jobs are idempotent.
 */
export class DynamoJobQueue implements Jobs {
  constructor(private readonly t: Table) {}

  async enqueue(job: Job): Promise<void> {
    await this.t.doc.send(
      new PutCommand({
        TableName: this.t.name,
        Item: {
          ...key(this.t, `JOB#${randomUUID()}`),
          // One string attribute: the worker reads it straight from the stream record.
          job: JSON.stringify(job),
          ttl: this.t.now() + JOB_TTL_SECONDS,
        },
      }),
    );
  }
}
