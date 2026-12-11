import { type Job, runJob } from "../jobs";
import { jobContext, tableFromEnv } from "./compose";

/** A DynamoDB stream record, reduced to what the worker reads. */
type StreamEvent = { Records: { dynamodb?: { NewImage?: { job?: { S?: string } } } }[] };

/** Started by the table's stream (a new `JOB#` item) or by the schedule (`{ kind: "expire" }`). */
type WorkerEvent = StreamEvent | Job;

const ctx = jobContext(process.env, tableFromEnv(process.env));

export async function handler(event: WorkerEvent): Promise<void> {
  if ("Records" in event) {
    for (const record of event.Records) {
      const raw = record.dynamodb?.NewImage?.job?.S;
      if (raw) await runJob(JSON.parse(raw) as Job, ctx);
    }
    return;
  }
  await runJob(event, ctx);
}
