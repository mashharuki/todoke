import {
  DATASET_IDS,
  type DatasetId,
  type DemoRun,
  type TicketPayload,
  type ZoneId,
} from "@todoke/shared";
import { Lism, Stack, Text } from "lism-css/react";
import { useState } from "react";
import {
  ApiRequestError,
  type EligibilityProofRequest,
  getRegistry,
  getRun,
  issueTicket,
  registerHousehold,
  startRun,
  toBase64,
  waitForRun,
} from "./api-client";
import { apiBase, SHOP_STORAGE_KEY } from "./config";
import { getHouseholdSecret } from "./zk/household-secret";

const STAGE_LABEL: Record<string, string> = {
  received: "受信",
  scored: "採点",
  "oracle-submitted": "Oracle 送信",
  "oracle-confirmed": "Oracle 確定・読み戻し",
};

function describeError(e: unknown): string {
  return e instanceof ApiRequestError ? `${e.message}（${e.code}）` : "API に接続できません";
}

export function Household() {
  const [datasetId, setDatasetId] = useState<DatasetId>("noto-full-v1");
  const [run, setRun] = useState<DemoRun>();
  const [waiting, setWaiting] = useState<"idle" | "waiting" | "confirmed" | "failed" | "timeout">(
    "idle",
  );
  const [zoneId, setZoneId] = useState<ZoneId>("NOTO-SUZU");
  const [shop, setShop] = useState(() => localStorage.getItem(SHOP_STORAGE_KEY) ?? "");
  const [ttl, setTtl] = useState("86400");
  const [ticket, setTicket] = useState<{ token: string; payload: TicketPayload }>();
  const [message, setMessage] = useState<string>();

  async function start() {
    setMessage(undefined);
    setTicket(undefined);
    setRun(undefined);
    setWaiting("waiting");
    try {
      const first = await startRun(apiBase, datasetId);
      setRun(first);
      const result = await waitForRun(() => getRun(apiBase, first.runId), {
        intervalMs: 2000,
        timeoutMs: 90_000,
        onUpdate: setRun,
      });
      setWaiting(result.outcome);
    } catch (e) {
      setWaiting("failed");
      setMessage(describeError(e));
    }
  }

  /** Peacetime: register this device's household (only its public commitment is sent). */
  async function register() {
    setMessage(undefined);
    try {
      const { commitmentFor } = await import("./zk/prover");
      const commitment = await commitmentFor(getHouseholdSecret());
      await registerHousehold(apiBase, {
        commitment: `0x${commitment.toString(16).padStart(64, "0")}`,
        zoneId,
      });
      setMessage(`この端末の世帯を ${zoneId} に登録しました`);
    } catch (e) {
      setMessage(
        e instanceof ApiRequestError && e.status === 401
          ? "この環境では、世帯の登録は登録機関（運用者）だけが行えます。登録を依頼してください"
          : `登録できません: ${describeError(e)}`,
      );
    }
  }

  /**
   * When the server requires eligibility proofs (it serves the registry), prove on this device
   * that the household is registered for the zone. The secret never leaves the device.
   */
  async function proofIfRequired(runId: string): Promise<EligibilityProofRequest | undefined> {
    let registry: Awaited<ReturnType<typeof getRegistry>>;
    try {
      registry = await getRegistry(apiBase);
    } catch (e) {
      if (e instanceof ApiRequestError && e.status === 503) return undefined; // proofs are off
      throw e;
    }
    setMessage("資格の証明を、この端末で生成しています…");
    const { proveEligibility } = await import("./zk/prover");
    const proved = await proveEligibility({
      secret: getHouseholdSecret(),
      zoneId,
      runId,
      shop,
      leaves: registry.leaves.map((l) => BigInt(l)),
    });
    return { proof: toBase64(proved.proof), publicInputs: proved.publicInputs };
  }

  async function issue() {
    if (!run) return;
    setMessage(undefined);
    try {
      localStorage.setItem(SHOP_STORAGE_KEY, shop);
      const eligibility = await proofIfRequired(run.runId);
      setTicket(
        await issueTicket(apiBase, run.runId, {
          zoneId,
          shop,
          ttlSeconds: Number(ttl),
          ...(eligibility && { eligibility }),
        }),
      );
      setMessage(undefined);
    } catch (e) {
      setTicket(undefined);
      setMessage(
        e instanceof Error && e.name === "NotRegisteredError"
          ? "この端末の世帯は、このゾーンに登録されていません（先に登録してください）"
          : `発券できません: ${describeError(e)}`,
      );
    }
  }

  const confirmed = waiting === "confirmed" && run?.oracle;

  return (
    <Stack g="20">
      <Lism as="h2" fz="2xl">
        支援パスの発行（つながる場所で）
      </Lism>
      <label>
        観測データ
        <select
          value={datasetId}
          onChange={(e) => setDatasetId(e.target.value as DatasetId)}
          style={{ display: "block" }}
        >
          {DATASET_IDS.map((id) => (
            <option key={id} value={id}>
              {id}
            </option>
          ))}
        </select>
      </label>
      <button type="button" disabled={waiting === "waiting"} onClick={start}>
        採点して Oracle に確定する
      </button>

      {run && (
        <Stack g="10">
          <Text>
            進捗:{" "}
            {run.stages
              .map((s) => `${STAGE_LABEL[s.stage] ?? s.stage}${s.status === "done" ? " ✓" : ""}`)
              .join(" → ")}
          </Text>
          {run.extraction?.map((e) => (
            <Text key={e.zoneId}>
              {e.zoneId} 断水:{" "}
              {e.status === "verified"
                ? `${e.outageHouseholds} 戸（原文 p.${e.source?.page}「${e.source?.quote}」と一致）`
                : `保留（${e.reason}）`}
            </Text>
          ))}
          {run.scores.map((s) => (
            <Text key={s.zoneId}>
              {s.zoneId}: 優先度 {s.priority ?? "未確定"} /{" "}
              {s.decision.status === "granted"
                ? `給付 ${s.decision.tier}`
                : s.decision.status === "held"
                  ? `保留（${s.decision.missing.join(", ")}）`
                  : "対象外"}
            </Text>
          ))}
          {run.oracle && (
            <Text>
              Oracle 取引: {run.oracle.txHash}
              {run.oracle.ledgerIndex !== undefined && `（台帳 ${run.oracle.ledgerIndex}）`}
            </Text>
          )}
          {run.error && <Text role="alert">失敗: {run.error.message}</Text>}
          {waiting === "timeout" && (
            <Text role="alert">
              Oracle が確定しませんでした。API に XRPL_ORACLE_SEED
              が未設定だと、採点までで止まり発券できません。
            </Text>
          )}
        </Stack>
      )}

      {confirmed && (
        <Stack g="10">
          <label>
            対象ゾーン
            <select
              value={zoneId}
              onChange={(e) => setZoneId(e.target.value as ZoneId)}
              style={{ display: "block" }}
            >
              {run.scores.map((s) => (
                <option key={s.zoneId} value={s.zoneId}>
                  {s.zoneId}
                </option>
              ))}
            </select>
          </label>
          <button type="button" onClick={register}>
            この端末の世帯を選んだゾーンに登録する（平時の操作）
          </button>
          <label>
            使う店舗のアドレス
            <input
              value={shop}
              onChange={(e) => setShop(e.target.value.trim())}
              placeholder="r..."
              style={{ display: "block", width: "100%" }}
            />
          </label>
          <label>
            有効期間（秒。60〜2592000、既定は 1 日）
            <input
              value={ttl}
              onChange={(e) => setTtl(e.target.value.trim())}
              inputMode="numeric"
              style={{ display: "block", width: "100%" }}
            />
          </label>
          <button
            type="button"
            disabled={shop === "" || !/^\d+$/.test(ttl) || Number(ttl) < 60}
            onClick={issue}
          >
            支援パスを発行する
          </button>
        </Stack>
      )}

      {message && <Text role="alert">{message}</Text>}

      {ticket && (
        <Stack g="10">
          <Text>
            発行しました: {ticket.payload.amount} RLUSD（{ticket.payload.tier}）／有効期限{" "}
            {new Date(ticket.payload.expiresAt * 1000).toLocaleString("ja-JP")}
          </Text>
          <Text>
            下の文字列が QR の中身です。レジの「支援パス」欄に貼り付けてください（QR
            画像は未実装）。
          </Text>
          <textarea readOnly rows={4} value={ticket.token} style={{ width: "100%" }} />
          <button type="button" onClick={() => navigator.clipboard.writeText(ticket.token)}>
            コピー
          </button>
        </Stack>
      )}
    </Stack>
  );
}
