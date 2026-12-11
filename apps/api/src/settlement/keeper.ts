import type { EscrowLedger } from "./ledger";
import { expireEscrows, retryFailedFundings } from "./service";
import type { FundingStore } from "./store";

/**
 * The Keeper: returns expired, unused Escrows to their donors without anyone asking, and starts
 * failed fundings again.
 * One run at a time: a slow ledger never stacks up overlapping runs.
 */
export function startKeeper(options: {
  store: FundingStore;
  ledger: EscrowLedger;
  intervalMs: number;
  now?: () => number;
  onResult?: (result: { cancelled: number; failed: number }) => void;
}): { tick: () => Promise<void>; stop: () => void } {
  const now = options.now ?? (() => Math.floor(Date.now() / 1000));
  let running = false;

  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const { cancelled, failed } = await expireEscrows(options.store, options.ledger, now());
      await retryFailedFundings(options.store, options.ledger, now());
      if (cancelled.length > 0 || failed.length > 0) {
        options.onResult?.({ cancelled: cancelled.length, failed: failed.length });
      }
    } finally {
      running = false;
    }
  };

  const timer = setInterval(() => void tick(), options.intervalMs);
  timer.unref();
  return { tick, stop: () => clearInterval(timer) };
}
