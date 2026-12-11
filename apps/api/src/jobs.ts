import type { OraclePublisher } from "./oracle/publisher";
import { publishRun } from "./runs/publish-run";
import type { RunStore } from "./runs/store";
import type { SettlementDeps } from "./settlement/routes";
import {
  executeSettlement,
  expireEscrows,
  fundTicket,
  retryFailedFundings,
} from "./settlement/service";

/**
 * Work that must go on after a request has been answered. Each job carries only IDs and is
 * IDEMPOTENT: it reads the current state and continues from there, so running it again (a retried
 * delivery, two workers at once) is safe.
 */
export type Job =
  | { kind: "fund"; ticketId: string }
  | { kind: "settle"; receiptIds: string[] }
  | { kind: "publish"; runId: string }
  | { kind: "expire" };

/** Where the requests hand jobs over. */
export interface Jobs {
  enqueue(job: Job): Promise<void>;
}

export type JobContext = {
  runs: RunStore;
  publisher?: OraclePublisher;
  settlement?: SettlementDeps;
  now?: () => number;
};

/** Does the work of one job. Never throws for a failure it records (the pass, receipt or run keeps it). */
export async function runJob(job: Job, ctx: JobContext): Promise<void> {
  const { settlement } = ctx;
  const now = ctx.now ?? (() => Math.floor(Date.now() / 1000));

  switch (job.kind) {
    case "fund": {
      const ticket = await settlement?.store.ticket(job.ticketId);
      if (!settlement || !ticket) return;
      await fundTicket(
        settlement.store,
        settlement.ledger,
        ticket.payload,
        settlement.graceSeconds,
      );
      return;
    }
    case "settle": {
      if (!settlement) return;
      const resume = [];
      for (const receiptId of job.receiptIds) {
        const open = (await settlement.store.escrowsOfReceipt(receiptId)).filter(
          (e) => e.status !== "finished",
        );
        if (open.length > 0) resume.push({ receiptId, escrows: open });
      }
      await executeSettlement(settlement.store, settlement.ledger, {
        assignments: [],
        resume,
        alreadySettled: [],
        rejected: [],
      });
      return;
    }
    case "publish": {
      const run = await ctx.runs.get(job.runId);
      // Only a run that has not been sent yet: a repeated delivery must not publish twice.
      if (!ctx.publisher || !run || run.status !== "scored") return;
      await publishRun(ctx.runs, ctx.publisher, job.runId);
      return;
    }
    case "expire": {
      if (!settlement) return;
      await expireEscrows(settlement.store, settlement.ledger, now());
      // The schedule is also what starts a failed funding again.
      await retryFailedFundings(
        settlement.store,
        settlement.ledger,
        now(),
        settlement.graceSeconds,
      );
      return;
    }
  }
}

/** Runs jobs in this process right after the request (local development and the demo server). */
export function inProcessJobs(ctx: JobContext): Jobs {
  return {
    async enqueue(job) {
      void runJob(job, ctx).catch((cause) => console.error(`job ${job.kind} failed:`, cause));
    },
  };
}
