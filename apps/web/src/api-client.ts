import type { Dashboard, DatasetId, DemoRun, TicketPayload, ZoneId } from "@todoke/shared";

export class ApiRequestError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiRequestError";
  }
}

async function call<T>(fetchFn: typeof fetch, url: string, init?: RequestInit): Promise<T> {
  const res = await fetchFn(url, init);
  const body: unknown = await res.json().catch(() => undefined);
  if (!res.ok) {
    const e = (body as { error?: { code?: string; message?: string } } | undefined)?.error;
    // The guard answers with plain text, not the API's JSON error shape.
    if (res.status === 401) {
      throw new ApiRequestError(
        "unauthorized",
        "管理者トークンが必要、または正しくありません",
        401,
      );
    }
    if (res.status === 429) {
      throw new ApiRequestError("rate_limited", "リクエストが多すぎます。少し待ってください", 429);
    }
    throw new ApiRequestError(
      e?.code ?? "http_error",
      e?.message ?? `HTTP ${res.status}`,
      res.status,
    );
  }
  return body as T;
}

const json = (body: unknown, headers: Record<string, string> = {}): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json", ...headers },
  body: JSON.stringify(body),
});

export const startRun = (base: string, datasetId: DatasetId, fetchFn: typeof fetch = fetch) =>
  call<DemoRun>(
    fetchFn,
    `${base}/api/demo/runs`,
    json({ datasetId }, { "Idempotency-Key": crypto.randomUUID() }),
  );

export const getRun = (base: string, runId: string, fetchFn: typeof fetch = fetch) =>
  call<DemoRun>(fetchFn, `${base}/api/demo/runs/${encodeURIComponent(runId)}`);

/** Base64 of bytes, in chunks (a 15 KB proof is too long to spread into one call). */
export function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

export type EligibilityProofRequest = {
  /** Base64 of the proof bytes. */
  proof: string;
  publicInputs: string[];
};

/** The household registry (public). 503 when the server does not require eligibility proofs. */
export const getRegistry = (base: string, fetchFn: typeof fetch = fetch) =>
  call<{ depth: number; root: string; leaves: string[] }>(fetchFn, `${base}/api/demo/registry`);

/** Registers a household's public commitment (the registrar's action). */
export const registerHousehold = (
  base: string,
  request: { commitment: string; zoneId: ZoneId },
  fetchFn: typeof fetch = fetch,
) =>
  call<{ index: number; leaf: string; root: string }>(
    fetchFn,
    `${base}/api/demo/registry`,
    json(request),
  );

export const issueTicket = (
  base: string,
  runId: string,
  request: {
    zoneId: ZoneId;
    shop: string;
    ttlSeconds?: number;
    eligibility?: EligibilityProofRequest;
  },
  fetchFn: typeof fetch = fetch,
) =>
  call<{ token: string; payload: TicketPayload }>(
    fetchFn,
    `${base}/api/demo/runs/${encodeURIComponent(runId)}/tickets`,
    json(request),
  );

export type SettleResult = {
  accepted: string[];
  resumed: string[];
  alreadySettled: string[];
  rejected: { receiptId: string; reason: string }[];
};

/** Sends the register's receipts for settlement. Safe to repeat: a receipt settles once. */
export const settleReceipts = (
  base: string,
  receipts: { receiptId: string; ticketId: string; amount: string; token: string }[],
  fetchFn: typeof fetch = fetch,
) => call<SettleResult>(fetchFn, `${base}/api/demo/settlements`, json({ receipts }));

/** How far one receipt's settlement has got on the ledger. undefined if the server does not know it. */
export async function getReceiptStatus(
  base: string,
  receiptId: string,
  fetchFn: typeof fetch = fetch,
): Promise<{ units: number; finished: number; error?: string } | undefined> {
  try {
    return await call(fetchFn, `${base}/api/demo/receipts/${encodeURIComponent(receiptId)}`);
  } catch (e) {
    if (e instanceof ApiRequestError && e.status === 404) return undefined;
    throw e;
  }
}

/** The Keeper: asks the server to return expired, unused Escrows to their donors. */
export const runExpiry = (base: string, fetchFn: typeof fetch = fetch) =>
  call<{ due: number }>(fetchFn, `${base}/api/demo/settlements/expire`, json({}));

/** Whether this server can issue Apple Wallet passes (it needs the operator's signing setup). */
export async function getWalletSupport(
  base: string,
  fetchFn: typeof fetch = fetch,
): Promise<boolean> {
  try {
    return (await call<{ apple: boolean }>(fetchFn, `${base}/api/demo/wallet`)).apple;
  } catch {
    return false;
  }
}

export const getDashboard = (base: string, fetchFn: typeof fetch = fetch) =>
  call<Dashboard>(fetchFn, `${base}/api/demo/dashboard`);

/**
 * Polls a run until the Oracle is confirmed, a stage failed, or the time is up.
 * A run stays at "scored" forever when the API has no Oracle publisher, hence the timeout.
 */
export async function waitForRun(
  fetchRun: () => Promise<DemoRun>,
  options: {
    intervalMs: number;
    timeoutMs: number;
    sleep?: (ms: number) => Promise<void>;
    onUpdate?: (run: DemoRun) => void;
  },
): Promise<{ run: DemoRun; outcome: "confirmed" | "failed" | "timeout" }> {
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let waited = 0;
  for (;;) {
    const run = await fetchRun();
    options.onUpdate?.(run);
    if (run.status === "oracle-confirmed") return { run, outcome: "confirmed" };
    if (run.error) return { run, outcome: "failed" };
    if (waited >= options.timeoutMs) return { run, outcome: "timeout" };
    await sleep(options.intervalMs);
    waited += options.intervalMs;
  }
}
