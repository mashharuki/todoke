import type { DemoRun, TicketPayload, ZoneId } from "@todoke/shared";
import { useEffect, useState } from "react";
import {
  ApiRequestError,
  type EligibilityProofRequest,
  getRegistry,
  getRun,
  issueTicket,
  registerHousehold,
  toBase64,
  waitForRun,
} from "./api-client";
import { apiBase, SHOP_STORAGE_KEY } from "./config";
import { PassTicket } from "./PassTicket";
import { RunResult } from "./RunResult";
import { pageHref } from "./router";
import { getHouseholdSecret } from "./zk/household-secret";

function describeError(e: unknown): string {
  return e instanceof ApiRequestError ? `${e.message}（${e.code}）` : "API に接続できません";
}

type RunState = "none" | "loading" | "confirmed" | "failed" | "timeout";

/**
 * The household's screen: pick the zone, register this device's household once, prove eligibility
 * on this device, and get a pass. `runId` is the observation the operator confirmed.
 */
export function Household({ runId }: { runId: string | undefined }) {
  const [run, setRun] = useState<DemoRun>();
  const [runState, setRunState] = useState<RunState>(runId ? "loading" : "none");
  const [zoneId, setZoneId] = useState<ZoneId>("NOTO-SUZU");
  const [shop, setShop] = useState(() => localStorage.getItem(SHOP_STORAGE_KEY) ?? "");
  const [ttl, setTtl] = useState("86400");
  const [ticket, setTicket] = useState<{ token: string; payload: TicketPayload }>();
  const [message, setMessage] = useState<string>();

  // Load the confirmed observation (wait for it when the operator has just started it).
  useEffect(() => {
    if (!runId) {
      setRun(undefined);
      setRunState("none");
      return;
    }
    let cancelled = false;
    setRun(undefined);
    setTicket(undefined);
    setRunState("loading");
    waitForRun(() => getRun(apiBase, runId), {
      intervalMs: 2000,
      timeoutMs: 90_000,
      onUpdate: (r) => {
        if (cancelled) return;
        setRun(r);
        const first = r.scores[0];
        if (first) setZoneId((z) => (r.scores.some((s) => s.zoneId === z) ? z : first.zoneId));
      },
    })
      .then((result) => !cancelled && setRunState(result.outcome))
      .catch((e) => {
        if (cancelled) return;
        setRunState("failed");
        setMessage(
          e instanceof ApiRequestError && e.status === 404
            ? "この観測は見つかりません。運営の画面で確定し直してください"
            : describeError(e),
        );
      });
    return () => {
      cancelled = true;
    };
  }, [runId]);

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
  async function proofIfRequired(id: string): Promise<EligibilityProofRequest | undefined> {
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
      runId: id,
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

  const confirmed = runState === "confirmed" && run?.oracle;
  const proving = message?.startsWith("資格の証明を");
  const succeeded = message !== undefined && /^この端末の世帯を .+ に登録しました$/.test(message);

  return (
    <section className="sheet">
      <div className="sheet__head">
        <span className="sheet__no" aria-hidden="true">
          壱
        </span>
        <h2>支援パスを受け取る</h2>
        <span className="sheet__where">つながる場所で</span>
      </div>
      <p className="sheet__sub">
        資格の証明は、この端末の中で作る。世帯の秘密は、端末の外に出ない。
      </p>

      <div className="stack">
        {runState === "none" && (
          <div className="empty">
            <p>まだ、運営が被害の観測を確定していません。</p>
            <a className="btn" href={pageHref("admin")}>
              運営の画面で観測を確定する
            </a>
          </div>
        )}
        {runState === "loading" && (
          <p className="note note--proof" role="status">
            運営が確定した観測を、読み込んでいます…
          </p>
        )}
        {runState === "timeout" && (
          <p className="note" role="alert">
            観測がまだ確定していません。運営の画面で確定してから、開き直してください。
          </p>
        )}

        {run && runState !== "none" && (
          <>
            <p className="stepcap">1. あなたのゾーンを選ぶ</p>
            <RunResult run={run} compact />
          </>
        )}

        {confirmed && (
          <div className="stack">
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

            <p className="stepcap">2. この端末の世帯を登録する</p>
            <div className="prereq">
              <button type="button" className="quiet" onClick={register}>
                この端末の世帯を選んだゾーンに登録する（平時の操作）
              </button>
              <p className="hint">初回だけ。登録済みの端末では不要です。</p>
            </div>

            <p className="stepcap">3. 使う店を決めて、パスを出す</p>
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
            role={proving || succeeded ? "status" : "alert"}
          >
            {message}
          </p>
        )}

        {ticket && (
          <>
            <PassTicket token={ticket.token} payload={ticket.payload} />
            <p className="hint">
              次は、店で使います。{" "}
              <a className="plain" href={pageHref("shop")}>
                店舗のレジの画面へ
              </a>
            </p>
          </>
        )}
      </div>
    </section>
  );
}
