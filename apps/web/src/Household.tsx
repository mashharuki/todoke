import {
  DATASET_IDS,
  type DatasetId,
  type DemoRun,
  type TicketPayload,
  type ZoneId,
} from "@todoke/shared";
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
import { PassTicket } from "./PassTicket";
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
  const proving = message?.startsWith("資格の証明を");

  return (
    <section className="sheet" id="p1">
      <div className="sheet__head">
        <span className="sheet__no" aria-hidden="true">
          壱
        </span>
        <h2>支援パスの発行</h2>
        <span className="sheet__where">つながる場所</span>
      </div>
      <p className="sheet__sub">
        被害の観測を台帳（XRPL）に確定し、世帯の資格を端末の中で証明してから、パスを出す。
      </p>

      <div className="stack">
        <p className="stepcap">A. 被害を確定する</p>
        <label>
          観測データ
          <select value={datasetId} onChange={(e) => setDatasetId(e.target.value as DatasetId)}>
            {DATASET_IDS.map((id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className={confirmed ? "ghost block" : "block"}
          disabled={waiting === "waiting"}
          onClick={start}
        >
          採点して Oracle に確定する
        </button>

        {run && (
          <div className="stack">
            <ol className="steps" aria-label="進捗">
              {run.stages.map((s) => (
                <li key={s.stage} data-done={s.status === "done"}>
                  {STAGE_LABEL[s.stage] ?? s.stage}
                  {s.status === "done" && <span className="visually-hidden"> ✓</span>}
                </li>
              ))}
            </ol>
            <div className="zones">
              {run.scores.map((s) => {
                const ex = run.extraction?.find((e) => e.zoneId === s.zoneId);
                return (
                  <div className="zone" key={s.zoneId}>
                    <div className="zone__name">
                      <span>{s.zoneId}</span>
                      {s.decision.status === "granted" ? (
                        <span className={`chip chip--${s.decision.tier}`}>
                          給付 {s.decision.tier}
                        </span>
                      ) : (
                        <span className="chip chip--held">
                          {s.decision.status === "held"
                            ? `保留（${s.decision.missing.join(", ")}）`
                            : "対象外"}
                        </span>
                      )}
                    </div>
                    <div className="zone__score">
                      <b>{s.priority ?? "—"}</b>
                      <span>優先度</span>
                    </div>
                    {ex && (
                      <p>
                        {s.zoneId} 断水:{" "}
                        {ex.status === "verified" ? (
                          <>
                            <b>{ex.outageHouseholds} 戸</b>{" "}
                            <span className="verified">
                              （原文 p.{ex.source?.page}「{ex.source?.quote}」と一致）
                            </span>
                          </>
                        ) : (
                          `保留（${ex.reason}）`
                        )}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
            {run.oracle && (
              <p className="mono">
                Oracle 取引: {run.oracle.txHash}
                {run.oracle.ledgerIndex !== undefined && `（台帳 ${run.oracle.ledgerIndex}）`}
              </p>
            )}
            {run.error && (
              <p className="note" role="alert">
                失敗: {run.error.message}
              </p>
            )}
            {waiting === "timeout" && (
              <p className="note" role="alert">
                Oracle が確定しませんでした。API に XRPL_ORACLE_SEED
                が未設定だと、採点までで止まり発券できません。
              </p>
            )}
          </div>
        )}

        {!confirmed && (
          <p className="empty">
            B. 採点が Oracle に確定すると、ここにゾーンと店舗の入力欄が出て、パスを発行できます。
          </p>
        )}

        {confirmed && (
          <div className="stack">
            <p className="stepcap">B. パスを出す</p>
            <label>
              対象ゾーン
              <select value={zoneId} onChange={(e) => setZoneId(e.target.value as ZoneId)}>
                {run.scores.map((s) => (
                  <option key={s.zoneId} value={s.zoneId}>
                    {s.zoneId}
                  </option>
                ))}
              </select>
            </label>
            <div className="prereq">
              <button type="button" className="quiet" onClick={register}>
                この端末の世帯を選んだゾーンに登録する（平時の操作）
              </button>
              <p className="hint">初回だけ。登録済みの端末では不要です。</p>
            </div>
            <div className="row row--2">
              <label>
                使う店舗のアドレス
                <input
                  value={shop}
                  onChange={(e) => setShop(e.target.value.trim())}
                  placeholder="r..."
                  autoComplete="off"
                  spellCheck={false}
                />
              </label>
              <label>
                有効期間（秒。60〜2592000、既定は 1 日）
                <input
                  value={ttl}
                  onChange={(e) => setTtl(e.target.value.trim())}
                  inputMode="numeric"
                />
              </label>
            </div>
            <button
              type="button"
              className="block"
              disabled={shop === "" || !/^\d+$/.test(ttl) || Number(ttl) < 60}
              onClick={issue}
            >
              支援パスを発行する
            </button>
          </div>
        )}

        {message && (
          <p
            className={proving ? "note note--proof" : "note"}
            role={
              proving || /^この端末の世帯を .+ に登録しました$/.test(message) ? "status" : "alert"
            }
          >
            {message}
          </p>
        )}

        {ticket && <PassTicket token={ticket.token} payload={ticket.payload} />}
      </div>
    </section>
  );
}
